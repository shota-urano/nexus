import {
  type BookSelection,
  type BookSelectionResult,
  type BooksListDetail,
  type BooksMonthSummary,
  bookSelectionResultSchema,
  booksListDetailSchema,
  booksMonthListSchema,
} from "../contracts/books";
import { deviceFetch } from "./device-api";

// 通信層 M09（DD-01 1.1）。Books の端末の API（DD-04 `listBooksMonths`、`getBooksList`、`setBookSelection`。
// CR-036）。応答を M10 の形で確かめる。
// - unauthorized: 401（MSG-020）。全面の知らせは M01 の枠が出す
// - notFound: 404（MSG-019）
// - failed: それ以外の失敗（つながらない、500、形が違う）

export type BooksResult<T> =
  | { status: "ok"; value: T }
  | { status: "unauthorized" }
  | { status: "notFound" }
  | { status: "failed" };

interface Schema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

async function call<T>(
  path: string,
  init: RequestInit,
  schema: Schema<T>,
): Promise<BooksResult<T>> {
  const signal = init.signal ?? undefined;
  let response: Response;
  try {
    response = await deviceFetch(path, init);
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: "failed" };
  }
  if (response.status === 401) return { status: "unauthorized" };
  if (response.status === 404) return { status: "notFound" };
  if (!response.ok) return { status: "failed" };
  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: "failed" };
  }
  const parsed = schema.safeParse(body);
  return parsed.success
    ? { status: "ok", value: parsed.data }
    : { status: "failed" };
}

export async function fetchBooksMonths(
  signal?: AbortSignal,
): Promise<BooksResult<BooksMonthSummary[]>> {
  const result = await call("/api/app/books", { signal }, booksMonthListSchema);
  return result.status === "ok"
    ? { status: "ok", value: result.value.items }
    : result;
}

export function fetchBooksList(
  contentId: number,
  signal?: AbortSignal,
): Promise<BooksResult<BooksListDetail>> {
  return call(`/api/app/books/${contentId}`, { signal }, booksListDetailSchema);
}

export function putBookSelection(
  contentId: number,
  candidateId: string,
  selection: BookSelection,
): Promise<BooksResult<BookSelectionResult>> {
  return call(
    `/api/app/books/${contentId}/candidates/${encodeURIComponent(candidateId)}/selection`,
    {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ selection }),
    },
    bookSelectionResultSchema,
  );
}
