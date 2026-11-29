import {
  type NoticeDetail,
  type NoticeSummary,
  noticeDetailSchema,
  noticeListSchema,
} from "../contracts/notice";
import { deviceFetch } from "./device-api";

// 通信層 M09（DD-01 1.1）。知らせの端末の API（DD-04 `listNotices`、`getNotice`。CR-033）。
// - unauthorized: 401（MSG-020）。全面の知らせは M01 の枠が出す
// - notFound: 404（MSG-019）

export type NoticeListResult =
  | { status: "ok"; value: NoticeSummary[] }
  | { status: "unauthorized" }
  | { status: "failed" };

export type NoticeDetailResult =
  | { status: "ok"; value: NoticeDetail }
  | { status: "unauthorized" }
  | { status: "notFound" }
  | { status: "failed" };

async function readJson(
  path: string,
  signal?: AbortSignal,
): Promise<
  | { status: "ok"; body: unknown }
  | { status: "unauthorized" | "notFound" | "failed" }
> {
  let response: Response;
  try {
    response = await deviceFetch(path, { signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: "failed" };
  }
  if (response.status === 401) return { status: "unauthorized" };
  if (response.status === 404) return { status: "notFound" };
  if (!response.ok) return { status: "failed" };
  try {
    return { status: "ok", body: (await response.json()) as unknown };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: "failed" };
  }
}

export async function fetchNotices(
  signal?: AbortSignal,
): Promise<NoticeListResult> {
  const result = await readJson("/api/app/notices", signal);
  if (result.status === "notFound") return { status: "failed" };
  if (result.status !== "ok") return { status: result.status };
  const parsed = noticeListSchema.safeParse(result.body);
  return parsed.success
    ? { status: "ok", value: parsed.data.items }
    : { status: "failed" };
}

export async function fetchNotice(
  contentId: number,
  signal?: AbortSignal,
): Promise<NoticeDetailResult> {
  const result = await readJson(`/api/app/notices/${contentId}`, signal);
  if (result.status !== "ok") return { status: result.status };
  const parsed = noticeDetailSchema.safeParse(result.body);
  return parsed.success
    ? { status: "ok", value: parsed.data }
    : { status: "failed" };
}
