import {
  type ConversationCapture,
  conversationCaptureListSchema,
  type MemoFollowup,
  type PutRestatementBody,
  memoFollowupSchema,
} from "../contracts/memo-followup";
import { deviceFetch } from "./device-api";

// 通信層 M09（DD-01 1.1）。メモの続きの端末の API（DD-04 `listConversationCaptures`、`putMemoRestatement`。CR-032）。

export type ConversationCapturesResult =
  | { status: "ok"; value: ConversationCapture[] }
  | { status: "unauthorized" }
  | { status: "failed" };

// 会話の中の書き残しとメモの続き（`listConversationCaptures`。FN-045）。
export async function fetchConversationCaptures(
  conversationId: number,
  signal?: AbortSignal,
): Promise<ConversationCapturesResult> {
  let response: Response;
  try {
    response = await deviceFetch(
      `/api/app/conversations/${conversationId}/captures`,
      { signal },
    );
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: "failed" };
  }
  if (response.status === 401) return { status: "unauthorized" };
  if (!response.ok) return { status: "failed" };
  try {
    const parsed = conversationCaptureListSchema.safeParse(
      await response.json(),
    );
    return parsed.success
      ? { status: "ok", value: parsed.data.items }
      : { status: "failed" };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: "failed" };
  }
}

// `putMemoRestatement`（FN-046）の結果。
// - locked: 409（MSG-057。brain-harness が受け取った後など）
// - failed: それ以外の失敗。画面は MSG-019 を出し、文を欄に残す
export type PutRestatementResult =
  | { status: "ok"; value: MemoFollowup }
  | { status: "unauthorized" }
  | { status: "locked" }
  | { status: "failed" };

export async function putMemoRestatement(
  captureId: number,
  body: PutRestatementBody,
): Promise<PutRestatementResult> {
  let response: Response;
  try {
    response = await deviceFetch(
      `/api/app/memo-followups/${captureId}/restatement`,
      {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    );
  } catch {
    return { status: "failed" };
  }
  if (response.status === 401) return { status: "unauthorized" };
  if (response.status === 409) return { status: "locked" };
  if (!response.ok) return { status: "failed" };
  try {
    const parsed = memoFollowupSchema.safeParse(await response.json());
    return parsed.success
      ? { status: "ok", value: parsed.data }
      : { status: "failed" };
  } catch {
    return { status: "failed" };
  }
}
