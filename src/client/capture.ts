import {
  type Capture,
  type PostCaptureBody,
  captureSchema,
} from "../contracts/capture";
import { deviceFetch } from "./device-api";

// 通信層 M09（DD-01 1.1）。チャットからの書き残しの端末の API `postCapture`（FN-043。CR-031）を呼ぶ。
// - ok: 残した書き残し（201）
// - unauthorized: 401（MSG-020）。全面の知らせは M01 の枠が出す
// - memo_without_content: 400 で MSG-054（内容を開かずに /memo）
// - rejected: ほかの 400、403、404。送り直しても通らないので MSG-019 を出す
// - failed: それ以外の失敗（つながらない、500、形が違う）。画面は MSG-056 を出し、文を欄に残す
export type PostCaptureResult =
  | { status: "ok"; value: Capture }
  | { status: "unauthorized" }
  | { status: "memo_without_content" }
  | { status: "rejected" }
  | { status: "failed" };

export async function postCapture(
  body: PostCaptureBody,
  signal?: AbortSignal,
): Promise<PostCaptureResult> {
  let response: Response;
  try {
    response = await deviceFetch("/api/app/captures", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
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
    return messageId === "MSG-054"
      ? { status: "memo_without_content" }
      : { status: "rejected" };
  }
  if (response.status === 403 || response.status === 404) {
    return { status: "rejected" };
  }
  if (response.status !== 201) return { status: "failed" };
  let json: unknown;
  try {
    json = await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: "failed" };
  }
  const parsed = captureSchema.safeParse(json);
  return parsed.success
    ? { status: "ok", value: parsed.data }
    : { status: "failed" };
}
