import { z } from "zod";
import type { Database } from "../../db/connection";
import {
  type EssenceSetValues,
  findEssenceContentIdByDate,
  insertEssenceSetRow,
  updateEssenceSetRow,
} from "../../repositories/essence";
import { daysBetween } from "../../shared/datetime";

// 本質のセットの受け取りの形の確かめと、セットを残す処理（DD-01 M36。DD-02 FN-007 手順 2、4。CR-026）。
// 形は `openapi.yaml` の `EssenceSetPayload` と BD-06 IF-002 3.3 による（ADR-019 で zod を使う）。
// 1つでも外れたら、セットの全体を断る。英語のセットと同じ道（POST `/api/learning/sets`）で、
// `lane` が `liberal` のものを受け取る（Q-106 の答え）。
// M14 の種類の一覧を読み込まず、同じ形の操作を公開する（DD-01 M14。輪を作らないため）。

export const ESSENCE_KIND = "essence";
// sharpen の教養レーンの `lane` の値（Q-111 の答え。sharpen の今の値のまま）。
export const ESSENCE_LANE = "liberal";
export const ESSENCE_SET_MAX_PROBLEMS = 60;

const DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

const targetDate = z.union([
  z.literal("today"),
  z
    .string()
    .regex(DATE_PATTERN)
    .refine((date) => daysBetween(date, date) === 0),
]);

const nonEmpty = z.string().min(1);

// 問題。本人は ○△× を付けず、自動の採点もしないので、答えの形と正解と選択肢は受け取るが確かめない
// （BD-06 IF-002 3.3）。手元で解く問題（`code`）は受け取らない。
// `phase`（CR-042）は、教材の中で先に答える問題（`before`）か、問題の段で答える問題（`after`）か。
// 省いたときは `after`。ほかの値は断る。
const problemSchema = z.object({
  no: z.number().int().min(1),
  kind: z.literal("quiz").optional(),
  phase: z.enum(["before", "after"]).optional(),
  questionMd: nonEmpty,
  answerMd: nonEmpty,
});

// 知らない項目は読み捨てる（DD-04 3.6）。`read`（読む教材）は英語だけなので、来たら断る（checkEssenceSet）。
// 先に答える問題があるセットの、教材の区切りの行（CR-042）。行の全体が `## 問1に答えたあとで読む` の行
// だけを区切りにする（行の終わりの CR は許す）。画面で分ける処理は共有の型層の `splitLessonAtDivider`
// （業務層から共有の型層は読めないので、同じ決まりをここにも置く）。
const LESSON_DIVIDER_LINE = /^## 問1に答えたあとで読む\r?$/m;

const setSchema = z
  .object({
    date: targetDate,
    lane: z.literal(ESSENCE_LANE),
    // 単元の名前は内容の見出しになるので、1行にする（DD-03 `content.title`）。
    theme: nonEmpty.refine((text) => !/[\n\r]/.test(text)),
    source: z.enum(["theme", "memo"]).optional(),
    lessonMd: nonEmpty,
    problems: z.array(problemSchema).min(1).max(ESSENCE_SET_MAX_PROBLEMS),
    closingMd: z.string().nullable().optional(),
  })
  .superRefine((set, ctx) => {
    const seen = new Set<number>();
    set.problems.forEach((problem, index) => {
      if (seen.has(problem.no)) {
        ctx.addIssue({
          code: "custom",
          path: ["problems", index, "no"],
          message: "",
        });
      }
      seen.add(problem.no);
    });
    // 先に答える問題があるのに区切りの行が無いセットは断る（CR-042）。
    const hasBefore = set.problems.some(
      (problem) => problem.phase === "before",
    );
    if (hasBefore && !LESSON_DIVIDER_LINE.test(set.lessonMd)) {
      ctx.addIssue({ code: "custom", path: ["lessonMd"], message: "" });
    }
  });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function failedField(error: z.ZodError): string {
  const path = error.issues[0]?.path ?? [];
  for (let i = path.length - 1; i >= 0; i -= 1) {
    const segment = path[i];
    if (typeof segment === "string") return segment;
  }
  return "本文";
}

interface CheckedSet {
  payload: Record<string, unknown>;
  rawBody: string;
}

export type EssenceBatchCheck =
  | { ok: true; date: string; items: CheckedSet[] }
  | { ok: false; msg: "MSG-033"; field: string; date: string | null };

export function checkEssenceSet(
  payload: unknown,
  rawBody?: string,
): EssenceBatchCheck {
  const knownDate = isRecord(payload)
    ? (() => {
        const parsed = targetDate.safeParse(payload.date);
        return parsed.success ? parsed.data : null;
      })()
    : null;
  if (!isRecord(payload)) {
    return { ok: false, msg: "MSG-033", field: "本文", date: knownDate };
  }
  if (payload.lane !== ESSENCE_LANE) {
    return { ok: false, msg: "MSG-033", field: "lane", date: knownDate };
  }
  // 読む教材は英語だけ。来たら断る（BD-06 IF-002 3.3）。
  if (payload.read !== undefined) {
    return { ok: false, msg: "MSG-033", field: "read", date: knownDate };
  }
  const parsed = setSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      msg: "MSG-033",
      field: failedField(parsed.error),
      date: knownDate,
    };
  }
  return {
    ok: true,
    date: parsed.data.date,
    items: [{ payload, rawBody: rawBody ?? JSON.stringify(payload) }],
  };
}

// 残す値。問題は番号と問題文と解答と、先に答える問題の印だけを残す（答えの形と正解は使わない。
// 原文には残る）。`phase` は `before` のときだけ残し、無い問題は `after` として読む（CR-042）。
function valuesOf(set: CheckedSet): EssenceSetValues {
  const { payload } = set;
  const problems = (payload.problems as Record<string, unknown>[]).map(
    (problem) => ({
      no: problem.no,
      ...(problem.phase === "before" ? { phase: "before" } : {}),
      questionMd: problem.questionMd,
      answerMd: problem.answerMd,
    }),
  );
  const closing = payload.closingMd;
  return {
    unitTitle: payload.theme as string,
    lessonBodyMd: payload.lessonMd as string,
    closingMd: typeof closing === "string" ? closing : null,
    problemsJson: JSON.stringify(problems),
    rawPayloadJson: set.rawBody,
  };
}

export function checkEssenceItem(raw: unknown) {
  const values = valuesOf(raw as CheckedSet);
  return {
    ok: true as const,
    item: {
      key: "",
      title: values.unitTitle,
      // 検索の本文（本質はレッスンの本文。DD-02 3章 P08、RD-03 R19）。
      searchBody: values.lessonBodyMd,
      insertDetail: (db: Database, contentId: number) =>
        insertEssenceSetRow(db, contentId, values),
      updateDetail: (db: Database, contentId: number) =>
        updateEssenceSetRow(db, contentId, values),
    },
  };
}

// 種類の一覧（M14）に登録する、本質のセットの受け取りの操作。
export const essenceIngest = {
  kind: ESSENCE_KIND,
  keyField: "date",
  // 記事の関係の判定はニュースだけ。
  relatesAfterIngest: false,
  checkBatch: checkEssenceSet,
  checkItem: checkEssenceItem,
  findContentId: (db: Database, date: string) =>
    findEssenceContentIdByDate(db, date),
};
