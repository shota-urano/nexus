import { z } from "zod";

// 共有の型層 M10（DD-01 1.1、ADR-019）。思考トレ（CR-038。ENT-030 お題、ENT-031 思考トレの記録）の形
// （`docs/api/openapi.yaml` の `ThinkingTopicPayload`、`ThinkingList`、`ThinkingDetail`、
// `ThinkingRecordForSender`。DD-04、BD-06 IF-019・IF-020 3.2）。sharpen の本文の知らない項目は読み捨てる。

export const THINKING_KINDS = [
  "question",
  "judgment",
  "taste",
  "refutation",
  "connection",
] as const;
export type ThinkingKind = (typeof THINKING_KINDS)[number];

export const THINKING_STATUSES = [
  "not_started",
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

export const THINKING_ANSWER_MAX_CHARS = 4000;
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
export const thinkingTopicPayloadSchema = z.object({
  date: thinkingDateSchema,
  kind: z.enum(THINKING_KINDS),
  theme: oneLine(200),
  topicMd: text(8000),
  answerFormatMd: text(4000),
  evidenceMd: text(60000, false).optional(),
  adversaryRoleMd: text(40000),
  judgeRoleMd: text(40000),
  weaknessLogMd: text(20000, false).optional(),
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

export const thinkingRetryBodySchema = z.object({
  step: z.enum(["adversary", "judge"]),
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

export const thinkingDetailSchema = z.object({
  date: thinkingDateSchema,
  kind: z.enum(THINKING_KINDS),
  theme: z.string(),
  topicMd: z.string(),
  answerFormatMd: z.string(),
  evidenceMd: z.string().nullable(),
  status: z.enum(THINKING_STATUSES),
  openedAt: dateTime.nullable(),
  v1: stepSchema.nullable(),
  adversary: aiSchema,
  v2: stepSchema.nullable(),
  evaluation: aiSchema,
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
}

// ホームの Thinking のカード（FN-020。CR-038）。
export const homeThinkingSchema = z.object({
  isRestDay: z.boolean(),
  today: z
    .object({
      date: thinkingDateSchema,
      kind: z.enum(THINKING_KINDS),
      status: z.enum(THINKING_STATUSES),
    })
    .nullable(),
  carryoverCount: z.number().int().min(0),
});
export type HomeThinking = z.infer<typeof homeThinkingSchema>;
