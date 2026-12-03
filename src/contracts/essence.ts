import { z } from "zod";

// 共有の型層 M10（DD-01 1.1、ADR-019）。本質の端末の API の求めと応答の形
// （`docs/api/openapi.yaml` の `PutEssenceAnswerBody`、`EssenceSetPage`、`EssenceSetDetail`、
// `EssenceAnswer`、`EssenceGrading`。DD-04 `listEssenceSets`、`getEssenceSet`、`putEssenceAnswer`。CR-026）。

// 答えの上限（BD-03 SCR-013-I01）。文字は Unicode の符号位置で数える。
export const ESSENCE_ANSWER_MAX_LENGTH = 500;
// 1回の完了で送る答えの件数の上限（問題の数の上限と同じ。BD-06 IF-002 3.3）。
export const ESSENCE_ANSWERS_MAX = 60;

export const essenceAnswerItemSchema = z
  .object({
    no: z.number().int().min(1),
    answer: z
      .string()
      .refine((value) => [...value].length <= ESSENCE_ANSWER_MAX_LENGTH),
  })
  .strict();

export const putEssenceAnswerBodySchema = z
  .object({
    answers: z.array(essenceAnswerItemSchema).min(1).max(ESSENCE_ANSWERS_MAX),
  })
  .strict();

export type EssenceAnswerItem = z.infer<typeof essenceAnswerItemSchema>;
export type PutEssenceAnswerBody = z.infer<typeof putEssenceAnswerBodySchema>;

const DATE_TIME_PATTERN =
  /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}\+09:00$/;
const DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const dateTime = z.string().regex(DATE_TIME_PATTERN);
const contentId = z.number().int().min(1);

export const essenceSetSummarySchema = z.object({
  contentId,
  unitTitle: z.string(),
  targetDate: z.string().regex(DATE_PATTERN),
  receivedAt: dateTime,
  isNew: z.boolean(),
  isRead: z.boolean(),
  isSaved: z.boolean(),
  isCompleted: z.boolean(),
  isGraded: z.boolean(),
});

export const essenceSetPageSchema = z.object({
  items: z.array(essenceSetSummarySchema),
  nextCursor: z.string().nullable(),
});

// 先に答える問題があるセットの、教材の区切りの行（CR-042）。行の全体がこの文字のものだけを区切りにする。
export const ESSENCE_LESSON_DIVIDER = "## 問1に答えたあとで読む";

// 教材を区切りの行で、題材（前）と、区切りの行から下（後）に分ける。区切りが無ければ null。
// 区切りが2つ以上あれば、最初の行で分ける。行の終わりの CR は区切りの一部として扱う。
export function splitLessonAtDivider(
  lessonMd: string,
): { head: string; rest: string } | null {
  const lines = lessonMd.split("\n");
  let offset = 0;
  for (const line of lines) {
    if (line.replace(/\r$/, "") === ESSENCE_LESSON_DIVIDER) {
      return { head: lessonMd.slice(0, offset), rest: lessonMd.slice(offset) };
    }
    offset += line.length + 1;
  }
  return null;
}

// 問題。完了の前は `answerMd` が null（DD-02 FN-032）。`phase` は教材の中で先に答える問題（`before`）か、
// 問題の段で答える問題（`after`）か（CR-042）。
export const essenceProblemSchema = z.object({
  no: z.number().int().min(1),
  phase: z.enum(["before", "after"]),
  questionMd: z.string().min(1),
  answerMd: z.string().min(1).nullable(),
});

export const essenceGradeSchema = z.object({
  no: z.number().int().min(1),
  grade: z.enum(["o", "d", "x"]),
  feedbackMd: z.string(),
});

export const essenceGradingSchema = z.object({
  grades: z.array(essenceGradeSchema),
  gradedAt: dateTime,
});

export const essenceAnswerSchema = z.object({
  contentId,
  answers: z.array(essenceAnswerItemSchema),
  completedAt: dateTime,
});

export const essenceContentStateSchema = z.object({
  contentId,
  isNew: z.boolean(),
  isRead: z.boolean(),
  isSaved: z.boolean(),
  savedAt: dateTime.nullable().optional(),
});

export const essenceSetDetailSchema = z.object({
  contentId,
  unitTitle: z.string(),
  targetDate: z.string().regex(DATE_PATTERN),
  lessonMd: z.string(),
  problems: z.array(essenceProblemSchema),
  closingMd: z.string().nullable(),
  hasImage: z.boolean(),
  state: essenceContentStateSchema,
  lastAnswer: essenceAnswerSchema.nullable(),
  grading: essenceGradingSchema.nullable(),
});

export type EssenceSetSummary = z.infer<typeof essenceSetSummarySchema>;
export type EssenceSetPage = z.infer<typeof essenceSetPageSchema>;
export type EssenceProblem = z.infer<typeof essenceProblemSchema>;
export type EssenceGrade = z.infer<typeof essenceGradeSchema>;
export type EssenceGrading = z.infer<typeof essenceGradingSchema>;
export type EssenceAnswer = z.infer<typeof essenceAnswerSchema>;
export type EssenceSetDetail = z.infer<typeof essenceSetDetailSchema>;
