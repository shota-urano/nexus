import { z } from "zod";

// 共有の型層 M10（DD-01 1.1、ADR-019）。単語帳（CR-034。ENT-026、ENT-027）の形
// （`docs/api/openapi.yaml` の `VocabState`、`VocabWord`、`VocabWordInput`、`VocabAnswerBody`、
// `VocabWordsForSender`、`VocabWordsPayload`。DD-04、BD-06 IF-016 3.2）。

export const VOCAB_STATES = ["unlearned", "learning"] as const;
export type VocabState = (typeof VOCAB_STATES)[number];
export const VOCAB_GRADES = ["o", "d", "x"] as const;
export type VocabGrade = (typeof VOCAB_GRADES)[number];

export const VOCAB_WORD_MAX_CHARS = 100;
export const VOCAB_MEANING_MAX_CHARS = 200;
export const VOCAB_EXAMPLE_MAX_CHARS = 300;
export const VOCAB_ANSWER_MAX_CHARS = 200;
// sharpen が1回に足せる語の数。
export const VOCAB_SENDER_ITEMS_MAX = 50;

const chars = (text: string): number => [...text].length;
// 台帳の表（`|` 区切り）に書き出せるよう、改行と `|` を含めない。
const cell = (max: number, required: boolean) =>
  z
    .string()
    .refine(
      (text) =>
        (!required || text.trim() !== "") &&
        chars(text) <= max &&
        !/[\r\n|]/.test(text),
    );

export const vocabWordInputSchema = z
  .object({
    word: cell(VOCAB_WORD_MAX_CHARS, true),
    meaning: cell(VOCAB_MEANING_MAX_CHARS, true),
    example: cell(VOCAB_EXAMPLE_MAX_CHARS, false),
  })
  .strict();
export type VocabWordInput = z.infer<typeof vocabWordInputSchema>;

export const vocabAnswerBodySchema = z
  .object({
    grade: z.enum(VOCAB_GRADES),
    answer: z.string().refine((text) => chars(text) <= VOCAB_ANSWER_MAX_CHARS),
    retry: z.boolean(),
  })
  .strict();
export type VocabAnswerBody = z.infer<typeof vocabAnswerBodySchema>;

export const vocabWordSchema = z.object({
  wordId: z.number().int().min(1),
  word: z.string(),
  meaning: z.string(),
  example: z.string(),
  state: z.enum(VOCAB_STATES),
  firstDate: z.string(),
  lastDate: z.string().nullable(),
  streak: z.number().int().min(0),
  nextDate: z.string().nullable(),
  lastResult: z.string(),
});
export type VocabWord = z.infer<typeof vocabWordSchema>;

// 覚えるの1語。
export const vocabLearnItemSchema = z.object({
  wordId: z.number().int().min(1),
  word: z.string(),
  meaning: z.string(),
  example: z.string(),
});
export type VocabLearnItem = z.infer<typeof vocabLearnItemSchema>;

// 復習の1語。`hint` は例の句の英語側の語を伏せたもの（伏せられなければ日本語側だけ）。
export const vocabReviewItemSchema = vocabLearnItemSchema.extend({
  hint: z.string(),
  streak: z.number().int().min(0),
  retry: z.boolean(),
});
export type VocabReviewItem = z.infer<typeof vocabReviewItemSchema>;

export const vocabStateSchema = z.object({
  today: z.string(),
  learn: z.array(vocabLearnItemSchema),
  due: z.array(vocabReviewItemSchema),
});
export type VocabStateView = z.infer<typeof vocabStateSchema>;

export const vocabWordListSchema = z.object({
  items: z.array(vocabWordSchema),
});

// sharpen が足す語（IF-016）。
export const vocabWordsPayloadSchema = z.object({
  items: z
    .array(
      z.object({
        word: cell(VOCAB_WORD_MAX_CHARS, true),
        meaning: cell(VOCAB_MEANING_MAX_CHARS, true),
        example: cell(VOCAB_EXAMPLE_MAX_CHARS, false),
      }),
    )
    .min(1)
    .max(VOCAB_SENDER_ITEMS_MAX),
});
