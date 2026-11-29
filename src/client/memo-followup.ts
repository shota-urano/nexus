import {
  type MemoFollowup,
  type PutRestatementBody,
  memoFollowupListSchema,
  memoFollowupSchema,
} from "../contracts/memo-followup";
import { deviceFetch } from "./device-api";

// 通信層 M09（DD-01 1.1）。メモの続きの端末の API（DD-04 `listMemoFollowups`、`putMemoRestatement`。CR-032）。

export type MemoFollowupListResult =
  | { status: "ok"; value: MemoFollowup[] }
  | { status: "unauthorized" }
  | { status: "failed" };

export async function fetchMemoFollowups(
  signal?: AbortSignal,
): Promise<MemoFollowupListResult> {
  let response: Response;
  try {
    response = await deviceFetch("/api/app/memo-followups", { signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: "failed" };
  }
  if (response.status === 401) return { status: "unauthorized" };
  if (!response.ok) return { status: "failed" };
  try {
    const parsed = memoFollowupListSchema.safeParse(await response.json());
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
