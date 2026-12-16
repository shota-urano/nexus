import { completeRun, type PickedRun } from "../../server/ai-jobs";
import type { Database } from "../../server/db/connection";
import {
  inReadTransaction,
  inWriteTransaction,
} from "../../server/db/transaction";
import {
  completeThinkingAi,
  completeWeaknessDraft,
  setThinkingAiText,
} from "../../server/repositories/thinking";
import type { Clock } from "../../server/shared/clock";
import { formatDateTime } from "../../server/shared/datetime";
import { NexusError } from "../../server/shared/errors";
import type { Logger } from "../../server/shared/logger";
import {
  buildThinkingPrompt,
  dropPendingSparringTurn,
  finishSparringTurn,
  streamSparringTurn,
  weaknessDraftOf,
  weaknessSuggestionOf,
} from "../../server/thinking";
import type { AiProvider } from "../ai-provider";
import type { ExecuteContext } from "./context";
import { readAiCall } from "./outcome";
import { buildAiInput } from "./prompt";

// 思考トレの反論と評価（FN-062。DD-02 FN-062、3章 P07。CR-038）と、壁打ちの発言と弱点1行の案（CR-046）の M25 の受け持ち。
// 1. M45 で決まりの文（役の指示の全文を含む）と材料を組み立てる。段が終わっていれば、何もせずに完了にする。
// 2. M26 で呼ぶ（ツール無し、`--model opus`。X-02 ADR-023）。文の続きを手元にため、500 ミリ秒ごとに置き換える。
// 3. 成功の終わりの出来事で、1つのトランザクションで本文を置き換えて段を完了にし（評価は弱点の下書きも）、
//    実行を完了にする。壁打ちの発言は 400 字（文の終わり）で切り、16分を過ぎていれば「そろそろ v2」を1回だけ添える（CR-047）。
//    弱点1行の案は「弱点: …」の行（無ければ最初の行）を残す。
// 失敗は 3章 P06 の失敗の扱い（purposes/index.ts の fail）に渡す。

export interface ThinkingDeps {
  db: Database;
  provider: AiProvider;
  clock: Clock;
  logger: Logger;
  flushIntervalMs?: number;
}

export const THINKING_FLUSH_INTERVAL_MS = 500;

class RunNotRunning extends Error {}

export async function runThinking(
  deps: ThinkingDeps,
  run: PickedRun,
  context: ExecuteContext = {},
): Promise<void> {
  const { db, provider, clock, logger } = deps;
  const step = run.purpose;
  const date = run.thinkingDate;
  if (
    (step !== "adversary" &&
      step !== "judge" &&
      step !== "sparring" &&
      step !== "weakness") ||
    date === null
  ) {
    throw new NexusError("INTERNAL", "思考トレの実行に日付が無い");
  }
  const prompt = inReadTransaction(db, () =>
    buildThinkingPrompt(db, date, step, clock.now()),
  );
  if (prompt === null) {
    // 段がもう終わっているか、記録が無い。二重に動かさない（DD-02 FN-062 手順 1）。
    // 壁打ちの発言は、v2 の後か30分を過ぎたら動かさず、待っていた発言を消す（CR-046）。
    inWriteTransaction(db, () => {
      if (step === "sparring") dropPendingSparringTurn(db, date);
      completeRun(db, run.aiRunId, clock.now());
    });
    logger.log({
      level: "warn",
      target: "FN-062",
      aiRunId: run.aiRunId,
      detail: "思考トレの段が動かせる状態でないので、実行を完了にした",
    });
    return;
  }
  const input = buildAiInput(prompt.rules, prompt.materials);

  let text = "";
  let written = "";
  const flush = () => {
    if (text === written) return;
    const snapshot = text;
    try {
      inWriteTransaction(db, () => {
        if (step === "sparring") {
          streamSparringTurn(
            db,
            date,
            prompt.turnSeq ?? 0,
            snapshot,
            clock.now(),
          );
        } else if (step === "adversary" || step === "judge") {
          setThinkingAiText(db, date, step, snapshot);
        }
      });
      written = snapshot;
    } catch (error) {
      logger.log({
        level: "warn",
        target: "FN-062",
        aiRunId: run.aiRunId,
        detail: "途中の文を書けなかった",
        error,
      });
    }
  };
  const timer = setInterval(
    flush,
    deps.flushIntervalMs ?? THINKING_FLUSH_INTERVAL_MS,
  );
  let result: string;
  try {
    const call = provider.call({
      purpose: step,
      input,
      signal: context.signal,
      runId: run.aiRunId,
    });
    result = await readAiCall(call, {
      signal: context.signal,
      onEvent: (event) => {
        if (event.type === "text") text += event.text;
      },
    });
  } finally {
    clearInterval(timer);
  }

  const body = result.trim() === "" ? text : result;
  const now = clock.now();
  try {
    inWriteTransaction(db, () => {
      if (step === "sparring") {
        finishSparringTurn(db, date, prompt.turnSeq ?? 0, body, now);
      } else if (step === "weakness") {
        completeWeaknessDraft(
          db,
          date,
          weaknessSuggestionOf(body),
          formatDateTime(now),
        );
      } else {
        completeThinkingAi(
          db,
          date,
          step,
          body,
          formatDateTime(now),
          step === "judge" ? weaknessDraftOf(body) : "",
        );
      }
      if (!completeRun(db, run.aiRunId, now)) throw new RunNotRunning();
    });
  } catch (error) {
    if (!(error instanceof RunNotRunning)) throw error;
    logger.log({
      level: "warn",
      target: "FN-062",
      aiRunId: run.aiRunId,
      detail: "実行が処理中でなくなったので、思考トレの文を残さなかった",
    });
  }
}
