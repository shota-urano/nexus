import {
  type VocabAnswerBody,
  type VocabStateView,
  type VocabWord,
  type VocabWordInput,
  vocabStateSchema,
  vocabWordListSchema,
  vocabWordSchema,
} from "../contracts/vocab";
import { deviceFetch } from "./device-api";

// 通信層 M09（DD-01 1.1）。単語帳の端末の API（DD-04 `getVocabState`、`listVocabWords`、`addVocabWord`、
// `editVocabWord`、`deleteVocabWord`、`markVocabLearned`、`answerVocab`。CR-034）。
// - conflict: 409 `state_conflict`（MSG-063。ほかの端末で答え済み、二重の送信）
// - duplicate: 409 `duplicate`（MSG-062。同じ語がもうある）

export type VocabResult<T> =
  | { status: "ok"; value: T }
  | { status: "unauthorized" }
  | { status: "conflict" }
  | { status: "duplicate" }
  | { status: "failed" };

async function call<T>(
  path: string,
  init: RequestInit,
  parse: (body: unknown) => T | null,
  signal?: AbortSignal,
): Promise<VocabResult<T>> {
  let response: Response;
  try {
    response = await deviceFetch(path, { ...init, signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: "failed" };
  }
  if (response.status === 401) return { status: "unauthorized" };
  if (response.status === 409) {
    try {
      const body = (await response.json()) as { error?: { code?: string } };
      return body.error?.code === "duplicate"
        ? { status: "duplicate" }
        : { status: "conflict" };
    } catch {
      return { status: "conflict" };
    }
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

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

const wordOf = (body: unknown): VocabWord | null => {
  const parsed = vocabWordSchema.safeParse(body);
  return parsed.success ? parsed.data : null;
};

export function fetchVocabState(
  signal?: AbortSignal,
): Promise<VocabResult<VocabStateView>> {
  return call(
    "/api/app/vocab",
    {},
    (body) => {
      const parsed = vocabStateSchema.safeParse(body);
      return parsed.success ? parsed.data : null;
    },
    signal,
  );
}

export function fetchVocabWords(
  signal?: AbortSignal,
): Promise<VocabResult<VocabWord[]>> {
  return call(
    "/api/app/vocab/words",
    {},
    (body) => {
      const parsed = vocabWordListSchema.safeParse(body);
      return parsed.success ? parsed.data.items : null;
    },
    signal,
  );
}

export function addVocabWord(
  input: VocabWordInput,
): Promise<VocabResult<VocabWord>> {
  return call("/api/app/vocab/words", json("POST", input), wordOf);
}

export function editVocabWord(
  wordId: number,
  input: VocabWordInput,
): Promise<VocabResult<VocabWord>> {
  return call(`/api/app/vocab/words/${wordId}`, json("PUT", input), wordOf);
}

export function deleteVocabWord(wordId: number): Promise<VocabResult<void>> {
  return call(
    `/api/app/vocab/words/${wordId}`,
    { method: "DELETE" },
    () => undefined,
  );
}

export function markVocabLearned(
  wordId: number,
): Promise<VocabResult<VocabWord>> {
  return call(
    `/api/app/vocab/words/${wordId}/learned`,
    { method: "POST" },
    wordOf,
  );
}

export function answerVocab(
  wordId: number,
  body: VocabAnswerBody,
): Promise<VocabResult<VocabWord>> {
  return call(
    `/api/app/vocab/words/${wordId}/answers`,
    json("POST", body),
    wordOf,
  );
}
