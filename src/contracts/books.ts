import { z } from "zod";
import { contentStateSchema } from "./news";

// 共有の型層 M10（DD-01 1.1、ADR-019）。Books（CR-036。ENT-028、ENT-029）の形
// （`docs/api/openapi.yaml` の `BooksListPayload`、`BooksSelections`、`BooksMonthSummary`、`BooksListDetail`、
// `BookSelectionResult`。DD-04、BD-06 IF-017・IF-018 3.2）。
// sharpen の本文の知らない項目は読み捨てる。

export const BOOKS_LANES = ["liberal", "en"] as const;
export type BooksLane = (typeof BOOKS_LANES)[number];

export const BOOK_KINDS = ["book", "doc", "paper", "course"] as const;
export type BookKind = (typeof BOOK_KINDS)[number];

// 本人の選択（画面の言葉は 未定・読む・要らない。Q-140 の答え）。
export const BOOK_SELECTIONS = ["undecided", "read", "skip"] as const;
export type BookSelection = (typeof BOOK_SELECTIONS)[number];

export const BOOKS_GROUPS_MAX = 4;
export const BOOKS_GROUP_CANDIDATES_MAX = 40;
export const BOOKS_CANDIDATES_MAX = 60;
export const BOOKS_THEME_MAX_CHARS = 100;
export const BOOK_TITLE_MAX_CHARS = 200;
export const BOOK_AUTHOR_MAX_CHARS = 200;
export const BOOK_REASON_MAX_CHARS = 4000;
export const BOOK_URL_MAX_CHARS = 2000;

export const BOOKS_MONTH_PATTERN = /^[0-9]{4}-(0[1-9]|1[0-2])$/;
export const BOOK_CANDIDATE_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

const chars = (text: string): number => [...text].length;
const oneLine = (max: number, allowEmpty = false) =>
  z
    .string()
    .refine(
      (text) =>
        (allowEmpty || text.trim() !== "") &&
        chars(text) <= max &&
        !/[\r\n]/.test(text),
    );

export const booksMonthSchema = z.string().regex(BOOKS_MONTH_PATTERN);
export const bookCandidateIdSchema = z
  .string()
  .regex(BOOK_CANDIDATE_ID_PATTERN);

export const bookCandidatePayloadSchema = z.object({
  id: bookCandidateIdSchema,
  title: oneLine(BOOK_TITLE_MAX_CHARS),
  author: oneLine(BOOK_AUTHOR_MAX_CHARS, true).optional(),
  year: z.number().int().min(1000).max(2100).optional(),
  kind: z.enum(BOOK_KINDS),
  reasonMd: z
    .string()
    .refine(
      (text) => text.trim() !== "" && chars(text) <= BOOK_REASON_MAX_CHARS,
    ),
  score: z.number().finite().min(0).max(100).optional(),
  url: z
    .string()
    .regex(/^https?:\/\//)
    .refine((text) => chars(text) <= BOOK_URL_MAX_CHARS)
    .optional(),
});
export type BookCandidatePayload = z.infer<typeof bookCandidatePayloadSchema>;

export const booksGroupPayloadSchema = z.object({
  lane: z.enum(BOOKS_LANES),
  theme: oneLine(BOOKS_THEME_MAX_CHARS),
  candidates: z
    .array(bookCandidatePayloadSchema)
    .min(1)
    .max(BOOKS_GROUP_CANDIDATES_MAX),
});
export type BooksGroupPayload = z.infer<typeof booksGroupPayloadSchema>;

// IF-017 の本文（FN-057）。候補は一覧の全体で60件まで、`id` は重ならない。
export const booksListPayloadSchema = z.object({
  month: booksMonthSchema,
  groups: z
    .array(booksGroupPayloadSchema)
    .min(1)
    .max(BOOKS_GROUPS_MAX)
    .refine(
      (groups) =>
        groups.reduce((sum, group) => sum + group.candidates.length, 0) <=
        BOOKS_CANDIDATES_MAX,
      { message: "candidates" },
    )
    .refine(
      (groups) => {
        const ids = groups.flatMap((group) =>
          group.candidates.map((c) => c.id),
        );
        return new Set(ids).size === ids.length;
      },
      { message: "id" },
    ),
});
export type BooksListPayload = z.infer<typeof booksListPayloadSchema>;

// 端末の選択の本文（FN-058）。
export const bookSelectionBodySchema = z.object({
  selection: z.enum(BOOK_SELECTIONS),
});

const id = z.number().int().min(1);
const nullableDateTime = z.string().nullable();

export const bookSelectionResultSchema = z.object({
  id: bookCandidateIdSchema,
  selection: z.enum(BOOK_SELECTIONS),
  selectedAt: nullableDateTime,
});
export type BookSelectionResult = z.infer<typeof bookSelectionResultSchema>;

// IF-018 の応答（FN-059）。
export const booksSelectionsSchema = z.object({
  month: booksMonthSchema,
  selections: z.array(
    z.object({
      id: bookCandidateIdSchema,
      lane: z.enum(BOOKS_LANES),
      selection: z.enum(BOOK_SELECTIONS),
      selectedAt: nullableDateTime,
    }),
  ),
});
export type BooksSelections = z.infer<typeof booksSelectionsSchema>;

export const booksMonthSummarySchema = z.object({
  contentId: id,
  month: booksMonthSchema,
  candidateCount: z.number().int().min(0),
  undecidedCount: z.number().int().min(0),
});
export type BooksMonthSummary = z.infer<typeof booksMonthSummarySchema>;

export const booksMonthListSchema = z.object({
  items: z.array(booksMonthSummarySchema),
});

export const bookCandidateSchema = z.object({
  id: bookCandidateIdSchema,
  title: z.string(),
  author: z.string(),
  year: z.number().int().nullable(),
  kind: z.enum(BOOK_KINDS),
  reasonMd: z.string(),
  score: z.number().nullable(),
  url: z.string().nullable(),
  selection: z.enum(BOOK_SELECTIONS),
  selectedAt: nullableDateTime,
});
export type BookCandidate = z.infer<typeof bookCandidateSchema>;

export const booksListDetailSchema = z.object({
  contentId: id,
  month: booksMonthSchema,
  receivedAt: z.string(),
  groups: z.array(
    z.object({
      lane: z.enum(BOOKS_LANES),
      theme: z.string(),
      candidates: z.array(bookCandidateSchema),
    }),
  ),
  state: contentStateSchema,
});
export type BooksListDetail = z.infer<typeof booksListDetailSchema>;
