import {
  type ThinkingAiStep,
  type ThinkingDetail,
  type ThinkingList,
  thinkingDetailSchema,
  thinkingListSchema,
} from "../contracts/thinking";
import { deviceFetch } from "./device-api";

// 通信層 M09（DD-01 1.1）。思考トレの端末の API（DD-04 `listThinking`、`getThinking`、`openThinking`、
// `putThinkingAnswer`、`putThinkingWeakness`、`retryThinkingRun`。CR-038。`postThinkingTurn`、`postThinkingTimer` は CR-046）。
// - conflict: 409（MSG-076。段が違う）
// - unauthorized: 401（MSG-020）。全面の知らせは M01 の枠が出す
// - notFound: 404（MSG-019）
// - failed: それ以外の失敗

export type ThinkingResult<T> =
  | { status: "ok"; value: T }
  | { status: "unauthorized" }
  | { status: "notFound" }
  | { status: "conflict" }
  | { status: "failed" };

interface Schema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

async function call<T>(
  path: string,
  init: RequestInit,
  schema: Schema<T>,
): Promise<ThinkingResult<T>> {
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
  if (response.status === 409) return { status: "conflict" };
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

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

export function fetchThinkingList(
  signal?: AbortSignal,
): Promise<ThinkingResult<ThinkingList>> {
  return call("/api/app/thinking", { signal }, thinkingListSchema);
}

export function fetchThinking(
  date: string,
  signal?: AbortSignal,
): Promise<ThinkingResult<ThinkingDetail>> {
  return call(`/api/app/thinking/${date}`, { signal }, thinkingDetailSchema);
}

export function openThinking(
  date: string,
): Promise<ThinkingResult<ThinkingDetail>> {
  return call(
    `/api/app/thinking/${date}/opened`,
    json("POST"),
    thinkingDetailSchema,
  );
}

export function putThinkingAnswer(
  date: string,
  step: "v1" | "v2",
  text: string,
  confidence: number,
): Promise<ThinkingResult<ThinkingDetail>> {
  return call(
    `/api/app/thinking/${date}/answers/${step}`,
    json("PUT", { text, confidence }),
    thinkingDetailSchema,
  );
}

export function putThinkingWeakness(
  date: string,
  text: string,
): Promise<ThinkingResult<ThinkingDetail>> {
  return call(
    `/api/app/thinking/${date}/weakness`,
    json("PUT", { text }),
    thinkingDetailSchema,
  );
}

export function retryThinkingRun(
  date: string,
  step: ThinkingAiStep,
): Promise<ThinkingResult<ThinkingDetail>> {
  return call(
    `/api/app/thinking/${date}/retry`,
    json("POST", { step }),
    thinkingDetailSchema,
  );
}

export function postThinkingTurn(
  date: string,
  text: string,
): Promise<ThinkingResult<ThinkingDetail>> {
  return call(
    `/api/app/thinking/${date}/turns`,
    json("POST", { text }),
    thinkingDetailSchema,
  );
}

export function postThinkingTimer(
  date: string,
  action: "pause" | "resume" | "activity",
): Promise<ThinkingResult<ThinkingDetail>> {
  return call(
    `/api/app/thinking/${date}/timer`,
    json("POST", { action }),
    thinkingDetailSchema,
  );
}
