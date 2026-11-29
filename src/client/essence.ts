import {
  type EssenceAnswer,
  type EssenceSetDetail,
  type EssenceSetPage,
  type PutEssenceAnswerBody,
  essenceAnswerSchema,
  essenceSetDetailSchema,
  essenceSetPageSchema,
} from "../contracts/essence";
import { deviceFetch } from "./device-api";
import type { FetchResult } from "./english";

// 通信層 M09（DD-01 1.1）。本質の端末の API を呼び、応答を M10 の形で確かめる
// （DD-04 `listEssenceSets`、`getEssenceSet`、`putEssenceAnswer`。CR-026）。
// 結果の形は英語（client/english）と同じ。

interface Schema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

async function getJson<T>(
  path: string,
  schema: Schema<T>,
  signal: AbortSignal | undefined,
): Promise<FetchResult<T>> {
  let response: Response;
  try {
    response = await deviceFetch(path, { signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: "failed" };
  }
  if (response.status === 401) return { status: "unauthorized" };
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

// `listEssenceSets`（FN-031）。
export function fetchEssenceSets(
  request: { cursor?: string | null; signal?: AbortSignal } = {},
): Promise<FetchResult<EssenceSetPage>> {
  const params = new URLSearchParams();
  if (request.cursor) params.set("cursor", request.cursor);
  const query = params.toString();
  const path = "/api/app/essence/sets";
  return getJson(
    query === "" ? path : `${path}?${query}`,
    essenceSetPageSchema,
    request.signal,
  );
}

// `getEssenceSet`（FN-032）。
export function fetchEssenceSet(
  contentId: number,
  signal?: AbortSignal,
): Promise<FetchResult<EssenceSetDetail>> {
  return getJson(
    `/api/app/essence/sets/${contentId}`,
    essenceSetDetailSchema,
    signal,
  );
}

// `getEssenceImage`（FN-032）の道。画面は `<img>` の `src` に使う。
export function essenceImagePath(contentId: number): string {
  return `/api/app/essence/sets/${contentId}/image`;
}

// `putEssenceAnswer`（FN-033）の結果。
// - ok: 残した答え
// - unauthorized: 401（MSG-020）。全面の知らせは M01 の枠が出す
// - rejected: 400、403。送り直しても通らないので MSG-019 を出す（DD-04 3.4）
// - failed: それ以外の失敗。画面は MSG-007 を出す
export type PutEssenceAnswerResult =
  | { status: "ok"; value: EssenceAnswer }
  | { status: "unauthorized" }
  | { status: "rejected" }
  | { status: "failed" };

export async function putEssenceAnswer(
  contentId: number,
  body: PutEssenceAnswerBody,
): Promise<PutEssenceAnswerResult> {
  let response: Response;
  try {
    response = await deviceFetch(`/api/app/essence/sets/${contentId}/answer`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { status: "failed" };
  }
  if (response.status === 401) return { status: "unauthorized" };
  if (response.status === 400 || response.status === 403) {
    return { status: "rejected" };
  }
  if (!response.ok) return { status: "failed" };
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    return { status: "failed" };
  }
  const parsed = essenceAnswerSchema.safeParse(json);
  return parsed.success
    ? { status: "ok", value: parsed.data }
    : { status: "failed" };
}
