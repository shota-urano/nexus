import { z } from "zod";

// 共有の型層 M10（DD-01 1.1、ADR-019）。思考トレ（CR-038。ENT-030 お題、ENT-031 思考トレの記録）の形
// （`docs/api/openapi.yaml` の `ThinkingTopicPayload`、`ThinkingList`、`ThinkingDetail`、
// `ThinkingRecordForSender`。DD-04、BD-06 IF-019・IF-020 3.2）。sharpen の本文の知らない項目は読み捨てる。
// CR-046（教養×Thinking 統合設計）: 壁打ち役の指示 `sparringRoleMd` のあるお題は「壁打ちの回」
// （v1 → 何往復でもの壁打ち → v2 → 今日の本質 → 弱点1行）、無いお題は今までの回（反論1回 → v2 → 評価 → 弱点1行）。

export const THINKING_KINDS = [
  "question",
  "judgment",
  "taste",
  "refutation",
  "connection",
  // CR-046: 目的トレ、つながりトレ、仕組みトレ（taste は今までのお題の表示のために残す）。
  "purpose",
  "linkage",
  "mechanism",
] as const;
export type ThinkingKind = (typeof THINKING_KINDS)[number];

export const THINKING_STATUSES = [
  "not_started",
  // 壁打ちの回の v1 の後、v2 の前（CR-046）。
  "sparring",
  "awaiting_adversary",
  "awaiting_v2",
  "awaiting_evaluation",
  "awaiting_weakness",
  "done",
] as const;
export type ThinkingStatus = (typeof THINKING_STATUSES)[number];

export const THINKING_RUN_STATES = [
  "queued",
  "running",
  "done",
  "failed",
  "cancelled",
] as const;
export type ThinkingRunState = (typeof THINKING_RUN_STATES)[number];

export const THINKING_MODES = ["sparring", "classic"] as const;
export type ThinkingMode = (typeof THINKING_MODES)[number];

export const THINKING_ANSWER_MAX_CHARS = 4000;
// 本人の壁打ちの1回の発言（CR-046）。
export const THINKING_TURN_MAX_CHARS = 2000;
// AI の壁打ちの1回の発言（統合設計 3。2026-12-16 に壁打ち役を「説明を1つ＋確かめの問いを1つ」の
// 教える役にしたので 250字から 400字にした。CR-047）。
export const THINKING_AI_TURN_MAX_CHARS = 400;
// v2 の後の AI のまとめ（会話の最後の発言）の上限。今日の本質の中身に本人の発言の引用とお題への当てはめを足すので長い（CR-048）。
export const THINKING_AI_SUMMARY_MAX_CHARS = 2400;
// 時計（統合設計 3「時間の扱い」）。分。
export const THINKING_TIMER = {
  // 残り時間の引き算のもと
  targetMinutes: 20,
  // 「そろそろ v2」
  nudgeMinutes: 16,
  // AI が発言しなくなる
  stopMinutes: 30,
  // 本人の入力も AI の発言も無いまま、この分たったら止まったとみなす
  idleMinutes: 10,
} as const;
export const THINKING_NUDGE_TEXT =
  "そろそろ答えを直す時間です。直した答えを書いてください。";
export const THINKING_WEAKNESS_MAX_CHARS = 200;
export const DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

const chars = (text: string): number => [...text].length;
const text = (max: number, required = true) =>
  z
    .string()
    .refine(
      (value) => (!required || value.trim() !== "") && chars(value) <= max,
    );
const oneLine = (max: number) =>
  z
    .string()
    .refine(
      (value) =>
        value.trim() !== "" && chars(value) <= max && !/[\r\n]/.test(value),
    );

export const thinkingDateSchema = z.string().regex(DATE_PATTERN);

// IF-019 の本文（FN-060）。
export const thinkingTopicPayloadSchema = z
  .object({
    date: thinkingDateSchema,
    kind: z.enum(THINKING_KINDS),
    theme: oneLine(200),
    topicMd: text(8000),
    answerFormatMd: text(4000),
    evidenceMd: text(60000, false).optional(),
    // 今までの回の反論役と評価役。壁打ちの回では要らない（CR-046）。
    adversaryRoleMd: text(40000).optional(),
    judgeRoleMd: text(40000).optional(),
    // 壁打ち役の指示（CR-046）。あれば壁打ちの回。本人には見せない。
    sparringRoleMd: text(40000).optional(),
    // 今日の本質（CR-046）。v2 の確定の前は端末に返さない。
    essenceMd: text(20000, false).optional(),
    // 前の日の採点（CR-046）。1行目はホームのカードに出す。
    previousScoreMd: text(8000, false).optional(),
    weaknessLogMd: text(20000, false).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.sparringRoleMd !== undefined) return;
    for (const key of ["adversaryRoleMd", "judgeRoleMd"] as const) {
      if (value[key] === undefined) {
        ctx.addIssue({ code: "custom", path: [key], message: "required" });
      }
    }
  });
export type ThinkingTopicPayload = z.infer<typeof thinkingTopicPayloadSchema>;

// 端末の答えの本文（FN-061。確信度は 0〜100 の10刻み。Q-147 の答え）。
export const thinkingAnswerBodySchema = z.object({
  text: text(THINKING_ANSWER_MAX_CHARS),
  confidence: z
    .number()
    .int()
    .min(0)
    .max(100)
    .refine((value) => value % 10 === 0),
});
export type ThinkingAnswerBody = z.infer<typeof thinkingAnswerBodySchema>;

// 弱点1行（FN-063。200文字まで、空と改行は不可。Q-148 の答え）。
export const thinkingWeaknessBodySchema = z.object({
  text: oneLine(THINKING_WEAKNESS_MAX_CHARS),
});

export const THINKING_AI_STEPS = [
  "adversary",
  "judge",
  "sparring",
  "weakness",
] as const;
export type ThinkingAiStep = (typeof THINKING_AI_STEPS)[number];

export const thinkingRetryBodySchema = z.object({
  step: z.enum(THINKING_AI_STEPS),
});

// 壁打ちの本人の発言（CR-046）。
export const thinkingTurnBodySchema = z.object({
  text: text(THINKING_TURN_MAX_CHARS),
});

// 時計の操作（CR-046）。pause: 中断、resume: 再開、activity: 入力中の知らせ（無入力の判定を延ばす）。
export const THINKING_TIMER_ACTIONS = ["pause", "resume", "activity"] as const;
export const thinkingTimerBodySchema = z.object({
  action: z.enum(THINKING_TIMER_ACTIONS),
});

const dateTime = z.string();

export const thinkingSummarySchema = z.object({
  date: thinkingDateSchema,
  kind: z.enum(THINKING_KINDS),
  theme: z.string(),
  status: z.enum(THINKING_STATUSES),
  weakness: z.string().nullable(),
});
export type ThinkingSummary = z.infer<typeof thinkingSummarySchema>;

export const thinkingListSchema = z.object({
  today: thinkingDateSchema,
  isRestDay: z.boolean(),
  items: z.array(thinkingSummarySchema),
});
export type ThinkingList = z.infer<typeof thinkingListSchema>;

const stepSchema = z.object({
  text: z.string(),
  confidence: z.number().int().min(0).max(100),
  lockedAt: dateTime,
});

const aiSchema = z.object({
  state: z.enum(THINKING_RUN_STATES).nullable(),
  text: z.string(),
  doneAt: dateTime.nullable(),
});

const turnSchema = z.object({
  seq: z.number().int().min(1),
  speaker: z.enum(["self", "ai"]),
  text: z.string(),
  // 本人は書いた時刻、AI はできた時刻。AI ができていなければ null。
  at: dateTime.nullable(),
  // AI の発言の一番新しい実行の状態。本人の発言は null。
  state: z.enum(THINKING_RUN_STATES).nullable(),
  // v2 の後の AI のまとめ（会話の最後の発言）だけ true。ほかの発言には付けない（CR-048）。
  summary: z.literal(true).optional(),
});
export type ThinkingTurn = z.infer<typeof turnSchema>;

export const THINKING_TIMER_STATES = [
  "running",
  "paused",
  "idle",
  "stopped",
] as const;
export type ThinkingTimerState = (typeof THINKING_TIMER_STATES)[number];

const timerSchema = z.object({
  // running: 数えている、paused: 中断している、idle: 10分の無入力で止まったとみなした、stopped: v2 を確定した
  state: z.enum(THINKING_TIMER_STATES),
  // お題を開いてから数えた秒（中断と無入力の間を除く。serverNow の時点）
  countedSeconds: z.number().int().min(0),
  // そのうち v1 の確定の後（壁打ち）の秒
  sparringSeconds: z.number().int().min(0),
  // 最後の入力（本人の入力か AI の発言）の時刻。端末が無入力の10分を数えるのに使う
  lastActivityAt: dateTime,
  serverNow: dateTime,
});
export type ThinkingTimer = z.infer<typeof timerSchema>;

export const thinkingDetailSchema = z.object({
  date: thinkingDateSchema,
  kind: z.enum(THINKING_KINDS),
  theme: z.string(),
  mode: z.enum(THINKING_MODES),
  topicMd: z.string(),
  answerFormatMd: z.string(),
  evidenceMd: z.string().nullable(),
  // v2 の確定の前は null（CR-046）
  essenceMd: z.string().nullable(),
  previousScoreMd: z.string().nullable(),
  status: z.enum(THINKING_STATUSES),
  openedAt: dateTime.nullable(),
  v1: stepSchema.nullable(),
  adversary: aiSchema,
  v2: stepSchema.nullable(),
  evaluation: aiSchema,
  // 壁打ちの回（CR-046）
  turns: z.array(turnSchema),
  timer: timerSchema.nullable(),
  weaknessAi: z.object({
    state: z.enum(THINKING_RUN_STATES).nullable(),
    doneAt: dateTime.nullable(),
  }),
  weaknessDraft: z.string(),
  weakness: z.string().nullable(),
  completedAt: dateTime.nullable(),
  durationMinutes: z.number().int().min(0).nullable(),
});
export type ThinkingDetail = z.infer<typeof thinkingDetailSchema>;

export interface ThinkingRecordForSender {
  date: string;
  kind: ThinkingKind;
  theme: string;
  topicMd: string;
  status: ThinkingStatus;
  v1: string | null;
  v1Confidence: number | null;
  v1LockedAt: string | null;
  adversaryMd: string | null;
  v2: string | null;
  v2Confidence: number | null;
  v2LockedAt: string | null;
  evaluationMd: string | null;
  weakness: string | null;
  openedAt: string | null;
  completedAt: string | null;
  durationMinutes: number | null;
  // CR-046
  mode: ThinkingMode;
  turns: { seq: number; speaker: "self" | "ai"; text: string; at: string }[];
  pauses: {
    reason: "manual" | "idle";
    pausedAt: string;
    resumedAt: string | null;
  }[];
  countedSeconds: number | null;
  sparringSeconds: number | null;
}

// ホームの Thinking のカード（FN-020。CR-038）。
export const homeThinkingSchema = z.object({
  isRestDay: z.boolean(),
  today: z
    .object({
      date: thinkingDateSchema,
      kind: z.enum(THINKING_KINDS),
      status: z.enum(THINKING_STATUSES),
      // 前の日の採点の1行目（CR-046）。無ければ null
      previousScoreLine: z.string().nullable(),
    })
    .nullable(),
  carryoverCount: z.number().int().min(0),
});
export type HomeThinking = z.infer<typeof homeThinkingSchema>;
