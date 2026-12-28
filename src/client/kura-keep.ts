import { type KuraKeep, kuraKeepSchema } from "../contracts/kura-keep";
import { deviceFetch } from "./device-api";

// 通信層 M09（DD-01 1.1）。記事の画面のアイコンから蔵に入れる端末の API（FN-072。CR-050）を呼ぶ。
// - ok: 今の印と一言
// - unauthorized: 401（MSG-020）。全面の知らせは M01 の枠が出す
// - failed: それ以外の失敗（つながらない、時間切れ、200 台でない、形が違う）
export type KuraKeepResult =
  | { status: "ok"; value: KuraKeep }
  | { status: "unauthorized" }
  | { status: "failed" };

// 返事が来ないまま「入れています」を出し続けないための時間切れ。何度送っても同じ結果なので、もう一度押せばよい。
const TIMEOUT_MS = 15_000;

async function call(path: string, init?: RequestInit): Promise<KuraKeepResult> {
  try {
    const response = await deviceFetch(`/api/app/contents/${path}`, {
      ...init,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 401) return { status: "unauthorized" };
    if (!response.ok) return { status: "failed" };
    const parsed = kuraKeepSchema.safeParse(await response.json());
    return parsed.success
      ? { status: "ok", value: parsed.data }
      : { status: "failed" };
  } catch {
    return { status: "failed" };
  }
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export const fetchKuraKeep = (contentId: number) => call(`${contentId}/kura`);

export const putKuraKeep = (contentId: number, isKept: boolean) =>
  call(`${contentId}/kura`, json("PUT", { isKept }));

export const addKuraKeepNote = (contentId: number, text: string) =>
  call(`${contentId}/kura/notes`, json("POST", { text }));
