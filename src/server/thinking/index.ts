import {
  type HomeThinking,
  THINKING_AI_SUMMARY_MAX_CHARS,
  THINKING_AI_TURN_MAX_CHARS,
  THINKING_NUDGE_TEXT,
  THINKING_TIMER,
  type ThinkingAiStep,
  type ThinkingAnswerBody,
  type ThinkingDetail,
  type ThinkingKind,
  type ThinkingList,
  type ThinkingMode,
  type ThinkingRecordForSender,
  type ThinkingRunState,
  type ThinkingStatus,
  type ThinkingTimer,
  type ThinkingTopicPayload,
} from "../../contracts/thinking";
import { enqueueThinking } from "../ai-jobs";
import type { Database } from "../db/connection";
import { toDbError } from "../db/errors";
import { inReadTransaction, inWriteTransaction } from "../db/transaction";
import { findLatestThinkingRun } from "../repositories/ai-run";
import {
  type ThinkingPauseRow,
  type ThinkingRecordRow,
  type ThinkingTopicRow,
  type ThinkingTurnRow,
  closeOpenThinkingPause,
  completeAiTurn,
  completeThinking,
  deletePendingAiTurns,
  ensureThinkingRecord,
  findPendingAiTurn,
  findThinkingRecord,
  findThinkingTopic,
  insertThinkingPause,
  insertThinkingTurn,
  listThinkingPauses,
  listThinkingRows,
  listThinkingTurns,
  lockThinkingAnswer,
  setLastActivity,
  setPendingAiTurnText,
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
// CR-046（教養×Thinking 統合設計 3・9 節）: 壁打ち役の指示 `sparringRoleMd` のあるお題は壁打ちの回。
// - v1 の後、本人と AI が何往復でも発言する（AI の最初の1手は v1 へのいちばん強い反論）。v2 を確定したら閉じる。
// - 時計: お題を開いた時刻から数え、中断と、10分の無入力（最後の入力の時刻で止まったとみなす）の間を除く。
//   30分を過ぎたら AI は発言しない。16分を過ぎた最初の AI の発言の最後に「そろそろ v2 を書いてください。」を1回だけ添える（CR-047）。
// - 今日の本質は v2 の確定の後だけ返す。その場の評価はせず、弱点1行の案を AI が壁打ちの記録から出す。
// - 土日もお題を受け取り、お休みの日は無い（`isRestDay` は互換のために残し、いつも偽）。

export type ThinkingStep = "v1" | "v2";
export type { ThinkingAiStep };
export type ThinkingTimerAction = "pause" | "resume" | "activity";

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
  postTurn(date: string, text: string): ThinkingDetail;
  timer(date: string, action: ThinkingTimerAction): ThinkingDetail;
  recordForSender(date: string): ThinkingRecordForSender | null;
}

export function modeOf(topic: { sparringRoleMd: string | null }): ThinkingMode {
  return topic.sparringRoleMd !== null ? "sparring" : "classic";
}

// 進み具合（DD-02 FN-061 手順 3。壁打ちの回は CR-046）。
export function thinkingStatus(
  record: ThinkingRecordRow | null,
  mode: ThinkingMode = "classic",
): ThinkingStatus {
  if (record === null || record.v1LockedAt === null) return "not_started";
  if (mode === "sparring") {
    if (record.v2LockedAt === null) return "sparring";
    if (record.completedAt === null) return "awaiting_weakness";
    return "done";
  }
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

// お休みの日は無い（土日もお題を受け取る。CR-046。Q-144 の答えを置き換えた）。互換のために値だけ残す。
function isRestDay(): boolean {
  return false;
}

// 弱点1行の案（壁打ちの回。CR-046）。「弱点: …」の行が無ければ、最初の空でない行。
export function weaknessSuggestionOf(text: string): string {
  const draft = weaknessDraftOf(text);
  if (draft !== "") return draft;
  const line = text
    .split(/\r?\n/)
    .map((part) => part.trim())
    .find((part) => part !== "");
  return line === undefined ? "" : [...line].slice(0, 200).join("");
}

// 前の日の採点の1行目（ホームのカード。CR-046）。Markdown の行頭の印と強調の印を外す。
export function previousScoreLineOf(markdown: string | null): string | null {
  if (markdown === null) return null;
  const line = markdown
    .split(/\r?\n/)
    .map((part) =>
      part
        .replace(/^\s*(?:#{1,6}\s+|[-*+>]\s+|\d+\.\s+)*/, "")
        .replace(/[*_`]/g, "")
        .trim(),
    )
    .find((part) => part !== "");
  return line === undefined ? null : line;
}

// ---- 時計（CR-046。統合設計 3「時間の扱い」） ----

const MINUTE_MS = 60 * 1000;
const IDLE_MS = THINKING_TIMER.idleMinutes * MINUTE_MS;

// [from, to) のうち、中断の間を除いた長さ（ミリ秒）。再開していない中断は `to` まで続くとみなす。
function countedMs(
  from: number,
  to: number,
  pauses: readonly ThinkingPauseRow[],
): number {
  if (to <= from) return 0;
  let total = to - from;
  for (const pause of pauses) {
    const start = Math.max(from, Date.parse(pause.pausedAt));
    const end = Math.min(
      to,
      pause.resumedAt === null ? to : Date.parse(pause.resumedAt),
    );
    if (end > start) total -= end - start;
  }
  return Math.max(0, total);
}

interface TimerParts {
  state: ThinkingTimer["state"];
  // 数え終わり（idle は最後の入力の時刻、stopped は v2 の確定の時刻）
  end: number;
  counted: number;
  sparring: number;
}

function timerParts(
  record: ThinkingRecordRow,
  pauses: readonly ThinkingPauseRow[],
  now: number,
): TimerParts {
  const opened = Date.parse(record.openedAt);
  const last = Date.parse(record.lastActivityAt ?? record.openedAt);
  let state: ThinkingTimer["state"];
  let end = now;
  if (record.v2LockedAt !== null) {
    state = "stopped";
    end = Date.parse(record.v2LockedAt);
  } else if (pauses.some((pause) => pause.resumedAt === null)) {
    state = "paused";
  } else if (now - last >= IDLE_MS) {
    state = "idle";
    end = last;
  } else {
    state = "running";
  }
  const v1 = record.v1LockedAt === null ? null : Date.parse(record.v1LockedAt);
  return {
    state,
    end,
    counted: countedMs(opened, end, pauses),
    sparring: v1 === null ? 0 : countedMs(Math.max(v1, opened), end, pauses),
  };
}

// 数えた分が30分を過ぎたか（過ぎたら AI は発言しない）。
function overStop(
  record: ThinkingRecordRow,
  pauses: readonly ThinkingPauseRow[],
  at: Date,
): boolean {
  return (
    timerParts(record, pauses, at.getTime()).counted >=
    THINKING_TIMER.stopMinutes * MINUTE_MS
  );
}

export function thinkingTimerOf(
  record: ThinkingRecordRow,
  pauses: readonly ThinkingPauseRow[],
  now: Date,
): ThinkingTimer {
  const parts = timerParts(record, pauses, now.getTime());
  return {
    state: parts.state,
    countedSeconds: Math.floor(parts.counted / 1000),
    sparringSeconds: Math.floor(parts.sparring / 1000),
    lastActivityAt: record.lastActivityAt ?? record.openedAt,
    serverNow: formatDateTime(now),
  };
}

// 時刻 `at` までに数えた分（壁打ちの記録の「何分」に使う）。`at` より後に始まった中断は数えに入らない。
function countedMinutesAt(
  record: ThinkingRecordRow,
  pauses: readonly ThinkingPauseRow[],
  at: string,
): number {
  const opened = Date.parse(record.openedAt);
  return Math.floor(countedMs(opened, Date.parse(at), pauses) / MINUTE_MS);
}

// 本人の入力か AI の発言があったことを時計に知らせる（v2 の確定の前だけ）。
// - 本人の入力（self）は、中断していれば再開する。10分以上入力が無かったら、最後の入力から今までを
//   無入力の中断として残す（最後の入力の時刻で止まったとみなす）。
// - AI の発言（ai）は、中断を閉じない。
export function touchThinkingTimer(
  db: Database,
  date: string,
  at: Date,
  by: "self" | "ai",
): void {
  const record = findThinkingRecord(db, date);
  if (record === null || record.v2LockedAt !== null) return;
  const now = formatDateTime(at);
  const pauses = listThinkingPauses(db, date);
  const open = pauses.some((pause) => pause.resumedAt === null);
  if (open) {
    if (by === "ai") return;
    closeOpenThinkingPause(db, date, now);
  } else {
    const last = record.lastActivityAt ?? record.openedAt;
    if (at.getTime() - Date.parse(last) >= IDLE_MS) {
      insertThinkingPause(db, date, "idle", last, now);
    }
  }
  setLastActivity(db, date, now);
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

function turnsOf(
  db: Database,
  date: string,
  turns: readonly ThinkingTurnRow[],
  v2LockedAt: string | null,
): ThinkingDetail["turns"] {
  const pending = turns.some(
    (turn) => turn.speaker === "ai" && turn.doneAt === null,
  );
  const run = pending ? findLatestThinkingRun(db, date, "sparring") : null;
  return turns.map((turn) => ({
    seq: turn.seq,
    speaker: turn.speaker,
    text: turn.body,
    at: turn.doneAt,
    state:
      turn.speaker === "self"
        ? null
        : turn.doneAt !== null
          ? "done"
          : ((run?.state ?? null) as ThinkingRunState | null),
    ...(isSummaryTurn(turn, v2LockedAt) ? { summary: true as const } : {}),
  }));
}

// v2 の後の AI のまとめか（v2 の確定と同じトランザクションで作るので、作った時刻が v2 の確定の時刻より前にならない。CR-048）。
function isSummaryTurn(
  turn: Pick<ThinkingTurnRow, "speaker" | "createdAt">,
  v2LockedAt: string | null,
): boolean {
  return (
    v2LockedAt !== null && turn.speaker === "ai" && turn.createdAt >= v2LockedAt
  );
}

function toDetail(
  db: Database,
  topic: ThinkingTopicRow,
  record: ThinkingRecordRow | null,
  now: Date,
): ThinkingDetail {
  const locked = record !== null && record.v1LockedAt !== null;
  const mode = modeOf(topic);
  const sparring = mode === "sparring";
  const v2Locked = record !== null && record.v2LockedAt !== null;
  return {
    date: topic.date,
    kind: topic.kind as ThinkingKind,
    theme: topic.theme,
    mode,
    topicMd: topic.topicMd,
    answerFormatMd: topic.answerFormatMd,
    evidenceMd: locked ? topic.evidenceMd : null,
    essenceMd: v2Locked ? topic.essenceMd : null,
    previousScoreMd: topic.previousScoreMd,
    status: thinkingStatus(record, mode),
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
    turns: sparring
      ? turnsOf(
          db,
          topic.date,
          listThinkingTurns(db, topic.date),
          record?.v2LockedAt ?? null,
        )
      : [],
    timer:
      sparring && record !== null
        ? thinkingTimerOf(record, listThinkingPauses(db, topic.date), now)
        : null,
    weaknessAi: {
      state: sparring
        ? ((findLatestThinkingRun(db, topic.date, "weakness")?.state ??
            null) as ThinkingRunState | null)
        : null,
      doneAt: record?.weaknessDraftDoneAt ?? null,
    },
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
    toDetail(db, topicOrThrow(date), findThinkingRecord(db, date), clock.now());
  const optional = (value: string | undefined) =>
    value === undefined || value.trim() === "" ? null : value;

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
          adversaryRoleMd: payload.adversaryRoleMd ?? null,
          judgeRoleMd: payload.judgeRoleMd ?? null,
          sparringRoleMd: payload.sparringRoleMd ?? null,
          essenceMd: optional(payload.essenceMd),
          previousScoreMd: optional(payload.previousScoreMd),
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
        isRestDay: isRestDay(),
        items: listThinkingRows(db).map((row) => ({
          date: row.date,
          kind: row.kind as ThinkingKind,
          theme: row.theme,
          status: thinkingStatus(row.record, row.mode),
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
        const sparring = modeOf(topicOrThrow(date)) === "sparring";
        ensureThinkingRecord(db, date, now);
        // 確定は本人の入力なので、先に時計に知らせる（v2 の後は時計が止まるため）。
        if (sparring) touchThinkingTimer(db, date, at, "self");
        const changed = lockThinkingAnswer(
          db,
          date,
          step,
          body.text.trim(),
          body.confidence,
          now,
          sparring,
        );
        if (changed !== 1) throw stateConflict();
        if (!sparring) {
          enqueueThinking(
            db,
            step === "v1" ? "adversary" : "judge",
            date,
            1,
            at,
          );
        } else if (step === "v1") {
          // AI の最初の1手（v1 へのいちばん強い反論）。
          insertThinkingTurn(db, date, "ai", "", now);
          enqueueThinking(db, "sparring", date, 1, at);
        } else {
          // v2 の後は壁打ちを閉じる。待っていた発言は消し、AI の最後の発言（まとめ）を1回だけ待ちに入れ、
          // 弱点1行の案を作る（まとめは CR-048。2026-12-17 本人「最後のまとめが会話の中で行われるイメージ」）。
          // 消した発言の実行が待ちのまま残っていれば、それがまとめを書く（同じまとめを2回呼ばない）。
          deletePendingAiTurns(db, date);
          insertThinkingTurn(db, date, "ai", "", now);
          if (findLatestThinkingRun(db, date, "sparring")?.state !== "queued") {
            enqueueThinking(db, "sparring", date, 1, at);
          }
          enqueueThinking(db, "weakness", date, 1, at);
        }
        return detail(date);
      });
    },

    postTurn(date, text) {
      const at = clock.now();
      const now = formatDateTime(at);
      return write(() => {
        if (modeOf(topicOrThrow(date)) !== "sparring") throw stateConflict();
        const record = findThinkingRecord(db, date);
        if (
          record === null ||
          record.v1LockedAt === null ||
          record.v2LockedAt !== null ||
          findPendingAiTurn(db, date) !== null
        ) {
          throw stateConflict();
        }
        touchThinkingTimer(db, date, at, "self");
        const touched = findThinkingRecord(db, date);
        const parts = timerParts(
          touched ?? record,
          listThinkingPauses(db, date),
          at.getTime(),
        );
        // 30分を過ぎたら AI は発言しないので、壁打ちはここまで（v2 を書く）。
        if (parts.counted >= THINKING_TIMER.stopMinutes * MINUTE_MS) {
          throw stateConflict();
        }
        insertThinkingTurn(db, date, "self", text.trim(), now);
        insertThinkingTurn(db, date, "ai", "", now);
        enqueueThinking(db, "sparring", date, 1, at);
        return detail(date);
      });
    },

    timer(date, action) {
      const at = clock.now();
      const now = formatDateTime(at);
      return write(() => {
        if (modeOf(topicOrThrow(date)) !== "sparring") throw stateConflict();
        const record = findThinkingRecord(db, date);
        if (record === null || record.v2LockedAt !== null) {
          throw stateConflict();
        }
        const pauses = listThinkingPauses(db, date);
        const open = pauses.some((pause) => pause.resumedAt === null);
        if (action === "pause") {
          if (!open) {
            // 無入力で止まっていたら、最後の入力の時刻から中断したことにする。
            const last = record.lastActivityAt ?? record.openedAt;
            const idle = at.getTime() - Date.parse(last) >= IDLE_MS;
            insertThinkingPause(db, date, "manual", idle ? last : now, null);
          }
        } else {
          touchThinkingTimer(db, date, at, "self");
        }
        return detail(date);
      });
    },

    confirmWeakness(date, text) {
      const now = formatDateTime(clock.now());
      return write(() => {
        const sparring = modeOf(topicOrThrow(date)) === "sparring";
        if (completeThinking(db, date, text.trim(), now, sparring) !== 1) {
          throw stateConflict();
        }
        return detail(date);
      });
    },

    retry(date, step) {
      const at = clock.now();
      return write(() => {
        const sparring = modeOf(topicOrThrow(date)) === "sparring";
        if (sparring !== (step === "sparring" || step === "weakness")) {
          throw stateConflict();
        }
        const record = findThinkingRecord(db, date);
        const run = findLatestThinkingRun(db, date, step);
        if (record === null || run === null || run.state !== "failed") {
          throw stateConflict();
        }
        if (step === "sparring") {
          const pending = findPendingAiTurn(db, date);
          if (pending === null) throw stateConflict();
          // 30分を過ぎたら AI は発言しないので、送り直さない。v2 の後のまとめは時計に関係なく送り直せる（CR-048）。
          if (
            record.v2LockedAt === null &&
            overStop(record, listThinkingPauses(db, date), at)
          ) {
            throw stateConflict();
          }
          setPendingAiTurnText(db, date, pending.seq, "");
        } else if (step === "weakness") {
          if (
            record.weaknessDraftDoneAt !== null ||
            record.completedAt !== null
          ) {
            throw stateConflict();
          }
        } else {
          const done =
            step === "adversary"
              ? record.adversaryDoneAt
              : record.evaluationDoneAt;
          if (done !== null) throw stateConflict();
          setThinkingAiText(db, date, step, "");
        }
        enqueueThinking(db, step, date, 1, at);
        return detail(date);
      });
    },

    recordForSender(date) {
      return read(() => {
        const topic = findThinkingTopic(db, date);
        if (topic === null) return null;
        const record = findThinkingRecord(db, date);
        const mode = modeOf(topic);
        const pauses = listThinkingPauses(db, date);
        const parts =
          mode === "sparring" && record !== null
            ? timerParts(record, pauses, clock.now().getTime())
            : null;
        return {
          date,
          kind: topic.kind as ThinkingKind,
          theme: topic.theme,
          topicMd: topic.topicMd,
          status: thinkingStatus(record, mode),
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
          mode,
          // できた発言だけ（本人は書いた時刻、AI はできた時刻）。
          turns: listThinkingTurns(db, date)
            .filter((turn) => turn.doneAt !== null)
            .map((turn) => ({
              seq: turn.seq,
              speaker: turn.speaker,
              text: turn.body,
              at: turn.doneAt ?? turn.createdAt,
            })),
          pauses: pauses.map((pause) => ({
            reason: pause.reason,
            pausedAt: pause.pausedAt,
            resumedAt: pause.resumedAt,
          })),
          countedSeconds:
            parts === null ? null : Math.floor(parts.counted / 1000),
          sparringSeconds:
            parts === null ? null : Math.floor(parts.sparring / 1000),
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
    isRestDay: isRestDay(),
    today:
      todayRow === null
        ? null
        : {
            date: todayRow.date,
            kind: todayRow.kind as ThinkingKind,
            status: thinkingStatus(todayRow.record, todayRow.mode),
            previousScoreLine: previousScoreLineOf(todayRow.previousScoreMd),
          },
    carryoverCount: rows.filter(
      (row) => row.date < today && row.record?.completedAt == null,
    ).length,
  };
}

// 文の終わりとみなす文字（ここで切れば文の途中で終わらない）。
const SENTENCE_ENDS = new Set(["。", "？", "?", "！", "!", "\n"]);

// AI の壁打ちの発言を長さの上限で切る。上限を超えたときは、上限の内側の最後の文の終わりで切る
// （12/16 の最初の発言が文の途中で切れたため。CR-047）。上限の半分より前にしか文の終わりが無ければ、上限で切る。
export function capAiTurn(
  text: string,
  max: number = THINKING_AI_TURN_MAX_CHARS,
): string {
  const chars = [...text.trim()];
  if (chars.length <= max) return chars.join("");
  const head = chars.slice(0, max);
  for (let i = head.length - 1; i >= max / 2; i--) {
    if (SENTENCE_ENDS.has(head[i]))
      return head
        .slice(0, i + 1)
        .join("")
        .trimEnd();
  }
  return head.join("");
}

// 「そろそろ答えを直す時間です。…」をもう添えた AI の発言があるか（添え書きは1回だけ。CR-047）。
function nudgeAdded(
  turns: readonly ThinkingTurnRow[],
  exceptSeq?: number,
): boolean {
  return turns.some(
    (turn) =>
      turn.speaker === "ai" &&
      turn.seq !== exceptSeq &&
      turn.doneAt !== null &&
      turn.body.includes(THINKING_NUDGE_TEXT),
  );
}

// AI の壁打ちの発言をできたことにする（M25 が書き込みのトランザクションの中で呼ぶ。CR-046）。
// 長さの上限で切り、16分を過ぎていて、まだ添えていなければ最後に「そろそろ答えを直す時間です。…」を1回だけ添え、
// 時計に AI の発言を知らせる（2026-12-16 まで毎回添えていて、AI の問いと重なった。CR-047）。
// できた時点で30分を過ぎていたら、発言を残さずに消す（統合設計 3「30分を過ぎたら AI は発言せず」）。
export function finishSparringTurn(
  db: Database,
  date: string,
  seq: number,
  text: string,
  at: Date,
): number {
  const record = findThinkingRecord(db, date);
  if (record === null) return 0;
  // v2 の後のまとめ（CR-048）。まとめの上限で切り、添え書きは付けず、時計は止まったまま。
  if (record.v2LockedAt !== null) {
    return completeAiTurn(
      db,
      date,
      seq,
      capAiTurn(text, THINKING_AI_SUMMARY_MAX_CHARS),
      formatDateTime(at),
    );
  }
  const pauses = listThinkingPauses(db, date);
  // できた時点で30分を過ぎていたら、AI は発言しないので残さない。
  if (record.v2LockedAt === null && overStop(record, pauses, at)) {
    deletePendingAiTurns(db, date);
    return 0;
  }
  const parts = timerParts(record, pauses, at.getTime());
  let body = capAiTurn(text);
  if (
    parts.counted >= THINKING_TIMER.nudgeMinutes * MINUTE_MS &&
    !body.includes(THINKING_NUDGE_TEXT) &&
    !nudgeAdded(listThinkingTurns(db, date), seq)
  ) {
    body = `${body}\n\n${THINKING_NUDGE_TEXT}`;
  }
  const changed = completeAiTurn(db, date, seq, body, formatDateTime(at));
  if (changed === 1) touchThinkingTimer(db, date, at, "ai");
  return changed;
}

// 動かせない AI の発言（v2 の後か30分を過ぎた）を消す（M25 が渡す内容を作れなかったとき）。
export function dropPendingSparringTurn(db: Database, date: string): void {
  deletePendingAiTurns(db, date);
}

// できていない AI の発言の途中の文を空に戻す（送り直しの前）。
export function clearPendingSparringTurn(db: Database, date: string): void {
  const pending = findPendingAiTurn(db, date);
  if (pending !== null) setPendingAiTurnText(db, date, pending.seq, "");
}

export function streamSparringTurn(
  db: Database,
  date: string,
  seq: number,
  text: string,
  at: Date,
): void {
  // 30分を過ぎたら途中の文も見せない（できた時点で消す）。
  const record = findThinkingRecord(db, date);
  if (record === null) return;
  if (record.v2LockedAt !== null) {
    setPendingAiTurnText(
      db,
      date,
      seq,
      capAiTurn(text, THINKING_AI_SUMMARY_MAX_CHARS),
    );
    return;
  }
  if (overStop(record, listThinkingPauses(db, date), at)) return;
  setPendingAiTurnText(db, date, seq, capAiTurn(text));
}

// 反論と評価の渡す内容（DD-02 3章 P07。RD-03 R55）。M25 が決まりの文と材料を受け取り、組み立てる。
// 壁打ちの発言と弱点1行の案は CR-046。`turnSeq` は壁打ちの発言で、文を書き込む AI の発言の番号。
export interface ThinkingPrompt {
  rules: string[];
  materials: { kind: string; body: string }[];
  turnSeq?: number;
}

// 壁打ちの記録を「AI（4分）: …」「本人（6分）: …」の形にする。
function transcriptOf(
  record: ThinkingRecordRow,
  pauses: readonly ThinkingPauseRow[],
  turns: readonly ThinkingTurnRow[],
): string {
  const lines = turns
    .filter(
      (turn) =>
        turn.doneAt !== null &&
        turn.body !== "" &&
        !isSummaryTurn(turn, record.v2LockedAt),
    )
    .map(
      (turn) =>
        `${turn.speaker === "self" ? "本人" : "AI"}（${countedMinutesAt(
          record,
          pauses,
          turn.doneAt ?? turn.createdAt,
        )}分）: ${turn.body}`,
    );
  return lines.length === 0 ? "（まだ発言は無い）" : lines.join("\n\n");
}

// 壁打ち役の決まりの文（統合設計 3「AI の役」）。sharpen の `sparringRoleMd` の上に、NEXUS が必ず守らせる分を足す。
// 2026-12-16 に壁打ち役を「理解させる役」に作り直した（CR-047）。進め方（説明と確かめの問い・3段・締め）は
// sharpen の `sparringRoleMd` に任せ、ここには NEXUS の都合で外せない決まりだけを置く。
export const SPARRING_RULES = [
  `1回の発言は${THINKING_AI_TURN_MAX_CHARS}字までにしてください。超えた分は NEXUS が文の終わりで切ります。`,
  "本人には「v1」「v2」という言い方が通じません。発言では「最初の答え」「直した答え」と言ってください。",
  "お題の結論（主張を採るか、どれを選ぶか、賛成度）は言わないでください。判断は本人がします。",
  "使ってよい事実は、お題、証拠パック、役の指示に書かれた原則の中身だけです。研究者の名前と出典は言わないでください。",
  "直前のあなたの発言と同じ問い（言い方を変えただけのものを含む）をくり返さないでください。",
  "経過（kind が elapsed）に NEXUS の添え書きのことが書いてあれば、それに従ってください。",
];

// v2 の後のまとめで NEXUS が必ず守らせる決まり（CR-048）。直した答えは確定済みなので、お題の答えは言ってよい。
export const SUMMARY_RULES = [
  `まとめは${THINKING_AI_SUMMARY_MAX_CHARS}字までにしてください。超えた分は NEXUS が文の終わりで切ります。`,
  "本人には「v1」「v2」という言い方が通じません。「最初の答え」「直した答え」と言ってください。",
  "使ってよい事実は、お題、証拠パック、役の指示に書かれた原則の中身、今日の本質だけです。研究者の名前と出典は、今日の本質の参考資料を写すときだけ書いてください。",
  "問いを置かないでください。本人はこのあと発言できません。",
];

// 今の経過（AI に渡す材料）。16分を過ぎたら、NEXUS の添え書きと重ならないよう AI に知らせる（CR-047）。
function elapsedBody(minutes: number, nudged: boolean): string {
  const base = `お題を開いてから ${minutes}分（20分が目安）`;
  if (minutes < THINKING_TIMER.nudgeMinutes) return base;
  return nudged
    ? `${base}。NEXUS は前の発言に「${THINKING_NUDGE_TEXT}」をもう添えました。同じ意味の促しを書かないでください。`
    : `${base}。この発言の最後に、NEXUS が「${THINKING_NUDGE_TEXT}」を1回だけ添えます。あなたは同じ意味の促しを書かず、この促しと別の問いも足さないでください。`;
}

export function buildThinkingPrompt(
  db: Database,
  date: string,
  step: ThinkingAiStep,
  now: Date = new Date(),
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
  if (step === "sparring" || step === "weakness") {
    if (topic.sparringRoleMd === null) return null;
    const pauses = listThinkingPauses(db, date);
    const turns = listThinkingTurns(db, date);
    const transcript = transcriptOf(record, pauses, turns);
    if (step === "sparring" && record.v2LockedAt !== null) {
      // v2 の後の AI のまとめ（会話の最後の発言。CR-048）。
      const pending = findPendingAiTurn(db, date);
      if (pending === null || !isSummaryTurn(pending, record.v2LockedAt)) {
        return null;
      }
      return {
        rules: [
          "あなたは思考トレの壁打ち役です。次の役の指示に従ってください。",
          topic.sparringRoleMd,
          "本人が直した答えを確定しました。これが会話の最後のあなたの発言です。役の指示の「まとめ」に従って、今日のまとめを書いてください。",
          "次の決まりも必ず守ってください。",
          ...SUMMARY_RULES,
          "材料は、お題（kind が topic）、本人の最初の答え（kind が v1）、証拠パック（kind が evidence。無いこともあります）、ここまでの壁打ち（kind が transcript。括弧の中はお題を開いてからの分）、本人の直した答え（kind が v2）、朝に用意した今日の本質（kind が essence。無いこともあります）です。",
          "日本語で、まとめの本文だけを書いてください。",
        ],
        materials: [
          { kind: "topic", body: topicBody },
          {
            kind: "v1",
            body: answer("最初の答え", record.v1Text, record.v1Confidence),
          },
          ...(topic.evidenceMd === null
            ? []
            : [{ kind: "evidence", body: topic.evidenceMd }]),
          { kind: "transcript", body: transcript },
          {
            kind: "v2",
            body: answer("直した答え", record.v2Text, record.v2Confidence),
          },
          ...(topic.essenceMd === null
            ? []
            : [{ kind: "essence", body: topic.essenceMd }]),
        ],
        turnSeq: pending.seq,
      };
    }
    if (step === "sparring") {
      const pending = findPendingAiTurn(db, date);
      if (
        record.v1LockedAt === null ||
        record.v2LockedAt !== null ||
        pending === null ||
        overStop(record, pauses, now)
      ) {
        return null;
      }
      const minutes = countedMinutesAt(record, pauses, formatDateTime(now));
      return {
        rules: [
          "あなたは思考トレの壁打ち役です。次の役の指示に従ってください。",
          topic.sparringRoleMd,
          "次の決まりも必ず守ってください。",
          ...SPARRING_RULES,
          "材料は、お題（kind が topic）、本人の最初の答え（kind が v1）、証拠パック（kind が evidence。無いこともあります）、ここまでの壁打ち（kind が transcript。括弧の中はお題を開いてからの分）、今の経過（kind が elapsed）です。",
          "日本語で、あなたの次の発言の本文だけを書いてください。",
        ],
        materials: [
          { kind: "topic", body: topicBody },
          {
            kind: "v1",
            body: answer("最初の答え", record.v1Text, record.v1Confidence),
          },
          ...(topic.evidenceMd === null
            ? []
            : [{ kind: "evidence", body: topic.evidenceMd }]),
          { kind: "transcript", body: transcript },
          {
            kind: "elapsed",
            body: elapsedBody(minutes, nudgeAdded(turns)),
          },
        ],
        turnSeq: pending.seq,
      };
    }
    if (record.v2LockedAt === null || record.weaknessDraftDoneAt !== null) {
      return null;
    }
    return {
      rules: [
        "あなたは思考トレの記録係です。本人が確定する「弱点1行」の案を作ります。",
        "最初の答え（kind が v1）、壁打ち、直した答え（kind が v2）の記録から、本人の考え方のつまずき（思考の癖）を1つだけ選び、「弱点: 」で始まる1行（200文字まで）で書いてください。次に同じ場面でどうするかが分かる言い方にしてください。",
        "本人の答えをほめないでください。原則の名前は、今日の本質（kind が essence）に出てくるものだけ使ってかまいません。",
        "材料は、お題（kind が topic）、最初の答え（kind が v1）、ここまでの壁打ち（kind が transcript）、直した答え（kind が v2）、今日の本質（kind が essence。無いこともあります）、弱点ログの直近の分（kind が weakness_log。無いこともあります）です。",
        "日本語で、「弱点: 」で始まる1行だけを書いてください。「v1」「v2」という言い方は使わず、「最初の答え」「直した答え」と書いてください。",
      ],
      materials: [
        { kind: "topic", body: topicBody },
        {
          kind: "v1",
          body: answer("最初の答え", record.v1Text, record.v1Confidence),
        },
        { kind: "transcript", body: transcript },
        {
          kind: "v2",
          body: answer("直した答え", record.v2Text, record.v2Confidence),
        },
        ...(topic.essenceMd === null
          ? []
          : [{ kind: "essence", body: topic.essenceMd }]),
        ...(topic.weaknessLogMd === null
          ? []
          : [{ kind: "weakness_log", body: topic.weaknessLogMd }]),
      ],
    };
  }
  if (topic.adversaryRoleMd === null || topic.judgeRoleMd === null) return null;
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
