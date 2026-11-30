import type {
  HomeThinking,
  ThinkingAnswerBody,
  ThinkingDetail,
  ThinkingKind,
  ThinkingList,
  ThinkingRecordForSender,
  ThinkingRunState,
  ThinkingStatus,
  ThinkingTopicPayload,
} from "../../contracts/thinking";
import { enqueueThinking } from "../ai-jobs";
import type { Database } from "../db/connection";
import { toDbError } from "../db/errors";
import { inReadTransaction, inWriteTransaction } from "../db/transaction";
import { findLatestThinkingRun } from "../repositories/ai-run";
import {
  type ThinkingRecordRow,
  type ThinkingTopicRow,
  completeThinking,
  ensureThinkingRecord,
  findThinkingRecord,
  findThinkingTopic,
  listThinkingRows,
  lockThinkingAnswer,
  setThinkingAiText,
  upsertThinkingTopic,
} from "../repositories/thinking";
import type { Clock } from "../shared/clock";
import { formatDate, formatDateTime } from "../shared/datetime";
import { NexusError } from "../shared/errors";

// 思考トレ（DD-01 M45。DD-02 FN-060〜FN-064、FN-020。CR-038）。
// - お題は sharpen が送る。同じ日付は v1 の確定の前だけ置き換える（RD-03 R59）。
// - v1、v2 は確定したら直せない（R53）。v1 の前は証拠パックを返さない（R54）。
// - 反論と評価の AI の実行は M20 の待ち行列に入れ、M25 が動かす（FN-062）。渡す内容もここで組み立てる（R55）。
// - 終えていないお題は持ち越す（R57）。所要時間は初めて開いた日時から完了まで（Q-152、Q-155 の答え）。

export type ThinkingStep = "v1" | "v2";
export type ThinkingAiStep = "adversary" | "judge";

export interface ThinkingService {
  receiveTopic(payload: ThinkingTopicPayload): {
    date: string;
    created: boolean;
  };
  list(): ThinkingList;
  get(date: string): ThinkingDetail;
  open(date: string): ThinkingDetail;
  lockAnswer(
    date: string,
    step: ThinkingStep,
    body: ThinkingAnswerBody,
  ): ThinkingDetail;
  confirmWeakness(date: string, text: string): ThinkingDetail;
  retry(date: string, step: ThinkingAiStep): ThinkingDetail;
  recordForSender(date: string): ThinkingRecordForSender | null;
}

// 進み具合（DD-02 FN-061 手順 3）。
export function thinkingStatus(
  record: ThinkingRecordRow | null,
): ThinkingStatus {
  if (record === null || record.v1LockedAt === null) return "not_started";
  if (record.adversaryDoneAt === null) return "awaiting_adversary";
  if (record.v2LockedAt === null) return "awaiting_v2";
  if (record.evaluationDoneAt === null) return "awaiting_evaluation";
  if (record.completedAt === null) return "awaiting_weakness";
  return "done";
}

// 所要時間（分）。完了していなければ null。
export function durationMinutes(
  record: ThinkingRecordRow | null,
): number | null {
  if (record === null || record.completedAt === null) return null;
  const ms = Date.parse(record.completedAt) - Date.parse(record.openedAt);
  return Math.max(0, Math.round(ms / 60000));
}

// 評価の最後の「弱点: …」の行（DD-02 FN-062 手順 3）。無ければ空。
export function weaknessDraftOf(evaluation: string): string {
  const matches = [...evaluation.matchAll(/^\s*弱点[:：]\s*(.+?)\s*$/gm)];
  const last = matches.at(-1);
  return last === undefined ? "" : [...last[1]].slice(0, 200).join("");
}

// 日本時間の今日が土曜か日曜か。
function isRestDay(now: Date): boolean {
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const day = jst.getUTCDay();
  return day === 0 || day === 6;
}

function aiOf(
  db: Database,
  date: string,
  step: ThinkingAiStep,
  text: string,
  doneAt: string | null,
): ThinkingDetail["adversary"] {
  const run = findLatestThinkingRun(db, date, step);
  return {
    state: (run?.state ?? null) as ThinkingRunState | null,
    text,
    doneAt,
  };
}

function toDetail(
  db: Database,
  topic: ThinkingTopicRow,
  record: ThinkingRecordRow | null,
): ThinkingDetail {
  const locked = record !== null && record.v1LockedAt !== null;
  return {
    date: topic.date,
    kind: topic.kind as ThinkingKind,
    theme: topic.theme,
    topicMd: topic.topicMd,
    answerFormatMd: topic.answerFormatMd,
    evidenceMd: locked ? topic.evidenceMd : null,
    status: thinkingStatus(record),
    openedAt: record?.openedAt ?? null,
    v1:
      record === null || record.v1LockedAt === null
        ? null
        : {
            text: record.v1Text ?? "",
            confidence: record.v1Confidence ?? 0,
            lockedAt: record.v1LockedAt,
          },
    adversary: aiOf(
      db,
      topic.date,
      "adversary",
      record?.adversaryMd ?? "",
      record?.adversaryDoneAt ?? null,
    ),
    v2:
      record === null || record.v2LockedAt === null
        ? null
        : {
            text: record.v2Text ?? "",
            confidence: record.v2Confidence ?? 0,
            lockedAt: record.v2LockedAt,
          },
    evaluation: aiOf(
      db,
      topic.date,
      "judge",
      record?.evaluationMd ?? "",
      record?.evaluationDoneAt ?? null,
    ),
    weaknessDraft: record?.weaknessDraft ?? "",
    weakness: record?.weakness ?? null,
    completedAt: record?.completedAt ?? null,
    durationMinutes: durationMinutes(record),
  };
}

function stateConflict(): NexusError {
  return new NexusError("STATE_CONFLICT", "思考トレの段が違う", {
    msg: "MSG-076",
  });
}

export function createThinking(deps: {
  db: Database;
  clock: Clock;
}): ThinkingService {
  const { db, clock } = deps;
  const read = <T>(fn: () => T): T => {
    try {
      return inReadTransaction(db, fn);
    } catch (error) {
      if (error instanceof NexusError) throw error;
      throw toDbError(error);
    }
  };
  const write = <T>(fn: () => T): T => {
    try {
      return inWriteTransaction(db, fn);
    } catch (error) {
      if (error instanceof NexusError) throw error;
      throw toDbError(error);
    }
  };
  const topicOrThrow = (date: string): ThinkingTopicRow => {
    const topic = findThinkingTopic(db, date);
    if (topic === null) throw new NexusError("NOT_FOUND", "お題が無い");
    return topic;
  };
  const detail = (date: string) =>
    toDetail(db, topicOrThrow(date), findThinkingRecord(db, date));

  return {
    receiveTopic(payload) {
      const now = formatDateTime(clock.now());
      return write(() => {
        const record = findThinkingRecord(db, payload.date);
        if (record !== null && record.v1LockedAt !== null) {
          throw new NexusError("STATE_CONFLICT", "思考トレは始まっている", {
            msg: "MSG-075",
          });
        }
        const created = upsertThinkingTopic(db, {
          date: payload.date,
          kind: payload.kind,
          theme: payload.theme.trim(),
          topicMd: payload.topicMd,
          answerFormatMd: payload.answerFormatMd,
          evidenceMd: payload.evidenceMd ?? null,
          adversaryRoleMd: payload.adversaryRoleMd,
          judgeRoleMd: payload.judgeRoleMd,
          weaknessLogMd: payload.weaknessLogMd ?? null,
          receivedAt: now,
        });
        return { date: payload.date, created };
      });
    },

    list() {
      const now = clock.now();
      return read(() => ({
        today: formatDate(now),
        isRestDay: isRestDay(now),
        items: listThinkingRows(db).map((row) => ({
          date: row.date,
          kind: row.kind as ThinkingKind,
          theme: row.theme,
          status: thinkingStatus(row.record),
          weakness: row.record?.weakness ?? null,
        })),
      }));
    },

    get(date) {
      return read(() => detail(date));
    },

    open(date) {
      const now = formatDateTime(clock.now());
      return write(() => {
        topicOrThrow(date);
        ensureThinkingRecord(db, date, now);
        return detail(date);
      });
    },

    lockAnswer(date, step, body) {
      const at = clock.now();
      const now = formatDateTime(at);
      return write(() => {
        topicOrThrow(date);
        ensureThinkingRecord(db, date, now);
        const changed = lockThinkingAnswer(
          db,
          date,
          step,
          body.text.trim(),
          body.confidence,
          now,
        );
        if (changed !== 1) throw stateConflict();
        enqueueThinking(db, step === "v1" ? "adversary" : "judge", date, 1, at);
        return detail(date);
      });
    },

    confirmWeakness(date, text) {
      const now = formatDateTime(clock.now());
      return write(() => {
        topicOrThrow(date);
        if (completeThinking(db, date, text.trim(), now) !== 1) {
          throw stateConflict();
        }
        return detail(date);
      });
    },

    retry(date, step) {
      const at = clock.now();
      return write(() => {
        topicOrThrow(date);
        const record = findThinkingRecord(db, date);
        const run = findLatestThinkingRun(db, date, step);
        const done =
          step === "adversary"
            ? record?.adversaryDoneAt
            : record?.evaluationDoneAt;
        if (
          record === null ||
          run === null ||
          run.state !== "failed" ||
          (done ?? null) !== null
        ) {
          throw stateConflict();
        }
        setThinkingAiText(db, date, step, "");
        enqueueThinking(db, step, date, 1, at);
        return detail(date);
      });
    },

    recordForSender(date) {
      return read(() => {
        const topic = findThinkingTopic(db, date);
        if (topic === null) return null;
        const record = findThinkingRecord(db, date);
        return {
          date,
          kind: topic.kind as ThinkingKind,
          theme: topic.theme,
          topicMd: topic.topicMd,
          status: thinkingStatus(record),
          v1: record?.v1Text ?? null,
          v1Confidence: record?.v1Confidence ?? null,
          v1LockedAt: record?.v1LockedAt ?? null,
          adversaryMd:
            record?.adversaryDoneAt != null ? record.adversaryMd : null,
          v2: record?.v2Text ?? null,
          v2Confidence: record?.v2Confidence ?? null,
          v2LockedAt: record?.v2LockedAt ?? null,
          evaluationMd:
            record?.evaluationDoneAt != null ? record.evaluationMd : null,
          weakness: record?.weakness ?? null,
          openedAt: record?.openedAt ?? null,
          completedAt: record?.completedAt ?? null,
          durationMinutes: durationMinutes(record),
        };
      });
    },
  };
}

// ホームの Thinking のカード（DD-02 FN-020）。M19 が読むトランザクションの中で呼ぶ。
export function thinkingForHome(db: Database, now: Date): HomeThinking {
  const today = formatDate(now);
  const rows = listThinkingRows(db);
  const todayRow = rows.find((row) => row.date === today) ?? null;
  return {
    isRestDay: isRestDay(now),
    today:
      todayRow === null
        ? null
        : {
            date: todayRow.date,
            kind: todayRow.kind as ThinkingKind,
            status: thinkingStatus(todayRow.record),
          },
    carryoverCount: rows.filter(
      (row) => row.date < today && row.record?.completedAt == null,
    ).length,
  };
}

// 反論と評価の渡す内容（DD-02 3章 P07。RD-03 R55）。M25 が決まりの文と材料を受け取り、組み立てる。
export interface ThinkingPrompt {
  rules: string[];
  materials: { kind: string; body: string }[];
}

export function buildThinkingPrompt(
  db: Database,
  date: string,
  step: ThinkingAiStep,
): ThinkingPrompt | null {
  const topic = findThinkingTopic(db, date);
  const record = findThinkingRecord(db, date);
  if (topic === null || record === null) return null;
  const topicBody = [
    `種目: ${topic.kind}`,
    `テーマ: ${topic.theme}`,
    "お題:",
    topic.topicMd,
    "回答の型:",
    topic.answerFormatMd,
  ].join("\n");
  const answer = (label: string, text: string | null, c: number | null) =>
    `${label}（確信度 ${c ?? "-"}%）:\n${text ?? ""}`;
  if (step === "adversary") {
    if (record.v1LockedAt === null || record.adversaryDoneAt !== null) {
      return null;
    }
    return {
      rules: [
        "あなたは思考トレの反論役です。次の役の指示に従ってください。",
        topic.adversaryRoleMd,
        "材料は、お題（kind が topic）、本人の最初の答え（kind が v1）、証拠パック（kind が evidence。無いこともあります）です。",
        "日本語で答えてください。",
      ],
      materials: [
        { kind: "topic", body: topicBody },
        { kind: "v1", body: answer("v1", record.v1Text, record.v1Confidence) },
        ...(topic.evidenceMd === null
          ? []
          : [{ kind: "evidence", body: topic.evidenceMd }]),
      ],
    };
  }
  if (record.v2LockedAt === null || record.evaluationDoneAt !== null) {
    return null;
  }
  return {
    rules: [
      "あなたは思考トレの評価役です。次の役の指示に従ってください。",
      topic.judgeRoleMd,
      "材料は、お題（kind が topic）、本人の最初の答え（kind が v1）、反論（kind が adversary）、本人の答え直し（kind が v2）、弱点ログの直近2週分（kind が weakness_log。無いこともあります）です。",
      "評価の最後の行に、「弱点: 」で始まる1行（200文字まで）で、本人の弱点の下書きを書いてください。",
      "日本語で答えてください。",
    ],
    materials: [
      { kind: "topic", body: topicBody },
      { kind: "v1", body: answer("v1", record.v1Text, record.v1Confidence) },
      { kind: "adversary", body: record.adversaryMd },
      { kind: "v2", body: answer("v2", record.v2Text, record.v2Confidence) },
      ...(topic.weaknessLogMd === null
        ? []
        : [{ kind: "weakness_log", body: topic.weaknessLogMd }]),
    ],
  };
}
