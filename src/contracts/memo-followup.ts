import { z } from "zod";
import { CAPTURE_KINDS } from "./capture";

// 共有の型層 M10（DD-01 1.1、ADR-019）。メモの続き（CR-032。ENT-024）の形
// （`docs/api/openapi.yaml` の `MemoFollowup`、`ConversationCapture`、`PutRestatementBody`、
// `MemoCandidatesPayload`、`MemoRecallPayload`。DD-04、BD-06 IF-014 3.2）。

export const MEMO_FOLLOWUP_STATES = [
  "awaiting_candidates",
  "awaiting_restatement",
  "awaiting_recall",
  "done",
] as const;
export type MemoFollowupState = (typeof MEMO_FOLLOWUP_STATES)[number];

export const RESTATEMENT_MAX_CHARS = 1000;
export const CANDIDATE_MAX_CHARS = 300;
export const RECALL_TEXT_MAX_CHARS = 500;
export const DRAFT_MAX_CHARS = 4000;

const chars = (text: string): number => [...text].length;
const oneLine = (max: number) =>
  z
    .string()
    .refine(
      (text) =>
        text.trim() !== "" && chars(text) <= max && !/[\r\n]/.test(text),
    );
const upTo = (max: number) => z.string().refine((text) => chars(text) <= max);

// 端末の言い直し（FN-046）。言い直しの文か、概念なしのどちらか一方。
export const putRestatementBodySchema = z.union([
  z.object({ text: oneLine(RESTATEMENT_MAX_CHARS) }).strict(),
  z.object({ noConcept: z.literal(true) }).strict(),
]);
export type PutRestatementBody = z.infer<typeof putRestatementBodySchema>;

export const memoRecallSchema = z
  .object({
    text: upTo(RECALL_TEXT_MAX_CHARS).refine((text) => text.trim() !== ""),
    connection: upTo(RECALL_TEXT_MAX_CHARS),
    source: upTo(RECALL_TEXT_MAX_CHARS),
  })
  .strict();
export type MemoRecall = z.infer<typeof memoRecallSchema>;

// brain-harness の候補（FN-047）。
export const memoCandidatesPayloadSchema = z
  .object({
    candidates: z.array(oneLine(CANDIDATE_MAX_CHARS)).min(1).max(3),
  })
  .strict();

// brain-harness の想起と下書き（FN-047）。
export const memoRecallPayloadSchema = z
  .object({
    recalls: z.array(memoRecallSchema).max(3),
    draftMd: z
      .string()
      .refine((text) => text.trim() !== "" && chars(text) <= DRAFT_MAX_CHARS)
      .nullable(),
  })
  .strict();

// 端末に返すメモの続き（FN-045）。
export const memoFollowupSchema = z.object({
  captureId: z.number().int().min(1),
  memoText: z.string(),
  contentTitle: z.string().nullable(),
  createdAt: z.string(),
  state: z.enum(MEMO_FOLLOWUP_STATES),
  candidates: z.array(z.string()).nullable(),
  restatement: z.string().nullable(),
  noConcept: z.boolean(),
  restatementTaken: z.boolean(),
  recalls: z.array(memoRecallSchema).nullable(),
  draftMd: z.string().nullable(),
  completedAt: z.string().nullable(),
});
export type MemoFollowup = z.infer<typeof memoFollowupSchema>;

// 会話の中の書き残し（FN-045。`listConversationCaptures`）。`/memo` にはメモの続きが付く。
export const conversationCaptureSchema = z.object({
  captureId: z.number().int().min(1),
  kind: z.enum(CAPTURE_KINDS),
  text: z.string(),
  createdAt: z.string(),
  contentTitle: z.string().nullable(),
  followup: memoFollowupSchema.nullable(),
});
export type ConversationCapture = z.infer<typeof conversationCaptureSchema>;

export const conversationCaptureListSchema = z.object({
  items: z.array(conversationCaptureSchema),
});
