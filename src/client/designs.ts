import {
  type DesignEntryDetail,
  type DesignEntryList,
  designEntryDetailSchema,
  designEntryListSchema,
  type DesignLink,
  designLinkListSchema,
  type DesignPartCatalog,
  designPartCatalogSchema,
  type PostDesignLinkBody,
  type PostDesignLinkResult,
  postDesignLinkResultSchema,
} from "../contracts/designs";
import { deviceFetch } from "./device-api";

// 通信層 M09（DD-01 1.1）。デザインのリンクの端末の API（DD-04 `listDesignLinks`、`postDesignLink`、
// `deleteDesignLink`。CR-043）と、解析結果（`listDesignEntries`、`getDesignEntry`。CR-044）、
// パーツ図鑑（`listDesignParts`。CR-045）。
// - ok: 読めた、残した（201、または前に残したリンクを返した 200）、消した（204）
// - unauthorized: 401（MSG-020）。全面の知らせは M01 の枠が出す
// - bad_url: 400 で MSG-079（URL の形が違う）
// - failed: それ以外の失敗（つながらない、ほかの 4xx、500、形が違う）

export type DesignResult<T> =
  | { status: "ok"; value: T }
  | { status: "unauthorized" }
  | { status: "bad_url" }
  | { status: "failed" };

async function call<T>(
  path: string,
  init: RequestInit,
  parse: (body: unknown) => T | null,
  signal?: AbortSignal,
): Promise<DesignResult<T>> {
  let response: Response;
  try {
    response = await deviceFetch(path, { ...init, signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: "failed" };
  }
  if (response.status === 401) return { status: "unauthorized" };
  if (response.status === 400) {
    const messageId = await response
      .json()
      .then((json: { error?: { messageId?: string } }) => json.error?.messageId)
      .catch(() => undefined);
    return messageId === "MSG-079"
      ? { status: "bad_url" }
      : { status: "failed" };
  }
  if (!response.ok) return { status: "failed" };
  if (response.status === 204) {
    return { status: "ok", value: undefined as T };
  }
  try {
    const value = parse(await response.json());
    return value === null ? { status: "failed" } : { status: "ok", value };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: "failed" };
  }
}

export function fetchDesignLinks(
  signal?: AbortSignal,
): Promise<DesignResult<DesignLink[]>> {
  return call(
    "/api/app/designs",
    {},
    (body) => {
      const parsed = designLinkListSchema.safeParse(body);
      return parsed.success ? parsed.data.items : null;
    },
    signal,
  );
}

export function postDesignLink(
  body: PostDesignLinkBody,
): Promise<DesignResult<PostDesignLinkResult>> {
  return call(
    "/api/app/designs",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
    (json) => {
      const parsed = postDesignLinkResultSchema.safeParse(json);
      return parsed.success ? parsed.data : null;
    },
  );
}

export function deleteDesignLink(
  designId: number,
): Promise<DesignResult<void>> {
  return call(
    `/api/app/designs/${designId}`,
    { method: "DELETE" },
    () => undefined,
  );
}

export function fetchDesignEntries(
  signal?: AbortSignal,
): Promise<DesignResult<DesignEntryList>> {
  return call(
    "/api/app/designs/entries",
    {},
    (body) => {
      const parsed = designEntryListSchema.safeParse(body);
      return parsed.success ? parsed.data : null;
    },
    signal,
  );
}

export function fetchDesignEntry(
  entryId: number,
  signal?: AbortSignal,
): Promise<DesignResult<DesignEntryDetail>> {
  return call(
    `/api/app/designs/entries/${entryId}`,
    {},
    (body) => {
      const parsed = designEntryDetailSchema.safeParse(body);
      return parsed.success ? parsed.data : null;
    },
    signal,
  );
}

// スクリーンショットの道（`getDesignEntryScreenshot`）。置き換えた画像を読み直すよう、置き換えた日時を付ける。
export function designScreenshotPath(entry: {
  entryId: number;
  updatedAt: string;
}): string {
  return `/api/app/designs/entries/${entry.entryId}/screenshot?v=${encodeURIComponent(entry.updatedAt)}`;
}

export function fetchDesignParts(
  signal?: AbortSignal,
): Promise<DesignResult<DesignPartCatalog>> {
  return call(
    "/api/app/designs/parts",
    {},
    (body) => {
      const parsed = designPartCatalogSchema.safeParse(body);
      return parsed.success ? parsed.data : null;
    },
    signal,
  );
}

// パーツの実例の画像の道（`getDesignPartImage`）。置き換えた画像を読み直すよう、置き換えた日時を付ける。
export function designPartImagePath(
  part: { partKey: string; updatedAt: string },
  position: number,
): string {
  return `/api/app/designs/parts/${encodeURIComponent(part.partKey)}/examples/${position}/image?v=${encodeURIComponent(part.updatedAt)}`;
}
