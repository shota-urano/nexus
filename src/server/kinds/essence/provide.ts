import { z } from "zod";
import type { Database } from "../../db/connection";
import { toDbError } from "../../db/errors";
import { inWriteTransaction } from "../../db/transaction";
import {
  findEssenceByDate,
  findEssenceContentIdByDate,
  findEssenceSetForSenderByDate,
  updateEssenceGrading,
  updateEssenceImage,
} from "../../repositories/essence";
import type { Clock } from "../../shared/clock";
import { formatDateTime } from "../../shared/datetime";
import { ESSENCE_LANE } from "./ingest";
import { type EssenceGrade, toGrading } from "./learning";

// sharpen とのやり取りのうち本質の分（DD-01 M36。DD-02 FN-013、FN-029、FN-030。CR-026）。
// セットと答えを読む（IF-003）、4コマの画像を受け取る（IF-002 3.3）、採点を受け取る（IF-006）。

// 4コマの画像の上限（BD-06 IF-002 3.3）。
export const ESSENCE_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
// 採点の本文の上限（BD-06 IF-006 3.2）。
export const ESSENCE_GRADING_MAX_BYTES = 64 * 1024;
// 返しの文の上限（BD-06 IF-006 3.2）。文字は Unicode の符号位置で数える。
export const ESSENCE_FEEDBACK_MAX_LENGTH = 4000;

export const ESSENCE_IMAGE_TYPES = ["image/jpeg", "image/png"] as const;
export type EssenceImageType = (typeof ESSENCE_IMAGE_TYPES)[number];

// 種類の印（本文の先頭）。JPEG は FF D8 FF、PNG は 89 50 4E 47 0D 0A 1A 0A。
const SIGNATURES: Record<EssenceImageType, number[]> = {
  "image/jpeg": [0xff, 0xd8, 0xff],
  "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
};

export function isEssenceImageType(value: string): value is EssenceImageType {
  return (ESSENCE_IMAGE_TYPES as readonly string[]).includes(value);
}

// 本文の先頭がその種類の印で始まるか（BD-02 FN-030）。
export function hasImageSignature(
  type: EssenceImageType,
  data: Uint8Array,
): boolean {
  const signature = SIGNATURES[type];
  if (data.length <= signature.length) return false;
  return signature.every((byte, index) => data[index] === byte);
}

// IF-006 の本文の形（`openapi.yaml` の `EssenceGradingPayload`）。
export const essenceGradingPayloadSchema = z
  .object({
    lane: z.literal(ESSENCE_LANE),
    grades: z
      .array(
        z.object({
          no: z.number().int().min(1),
          grade: z.enum(["o", "d", "x"]),
          feedbackMd: z
            .string()
            .refine(
              (value) => [...value].length <= ESSENCE_FEEDBACK_MAX_LENGTH,
            ),
        }),
      )
      .min(1)
      .max(60),
  })
  .superRefine((payload, ctx) => {
    const seen = new Set<number>();
    payload.grades.forEach((grade, index) => {
      if (seen.has(grade.no)) {
        ctx.addIssue({
          code: "custom",
          path: ["grades", index, "no"],
          message: "",
        });
      }
      seen.add(grade.no);
    });
  });

// `openapi.yaml` の `EssenceResultForSender`。
export interface EssenceResultForSender {
  date: string;
  grades: { no: number; answer: string; grade?: "o" | "d" | "x" }[];
  feeling: "";
  completedAt: string;
  gradedAt: string | null;
}

export type EssenceResultOutcome =
  | { ok: true; result: EssenceResultForSender }
  | { ok: false; reason: "no_answer" | "no_set" };

export type EssenceImageOutcome =
  { ok: true; receivedAt: string } | { ok: false; reason: "no_set" };

export type EssenceGradingOutcome =
  | { ok: true; gradedAt: string }
  | { ok: false; reason: "no_set" | "no_answer" | "unknown_problem" };

export interface EssenceForSender {
  readSet(date: string): Record<string, unknown> | null;
  readResult(date: string): EssenceResultOutcome;
  putImage(
    date: string,
    type: EssenceImageType,
    data: Uint8Array,
  ): EssenceImageOutcome;
  putGrading(date: string, grades: EssenceGrade[]): EssenceGradingOutcome;
}

export function createEssenceForSender(deps: {
  db: Database;
  clock: Clock;
}): EssenceForSender {
  const { db, clock } = deps;

  return {
    readSet(date) {
      const row = findEssenceSetForSenderByDate(db, date);
      if (row === null) return null;
      const raw = JSON.parse(row.rawPayloadJson) as Record<string, unknown>;
      return { ...raw, date, receivedAt: row.receivedAt };
    },

    readResult(date) {
      const row = findEssenceByDate(db, date);
      if (row === null) return { ok: false, reason: "no_set" };
      if (row.answer === null) return { ok: false, reason: "no_answer" };
      const grading = toGrading(row.answer);
      const gradeOf = new Map(
        (grading?.grades ?? []).map((grade) => [grade.no, grade.grade]),
      );
      const answers = JSON.parse(row.answer.answersJson) as {
        no: number;
        answer: string;
      }[];
      return {
        ok: true,
        result: {
          date,
          grades: answers.map((answer) => {
            const grade = gradeOf.get(answer.no);
            return grade === undefined
              ? { no: answer.no, answer: answer.answer }
              : { no: answer.no, answer: answer.answer, grade };
          }),
          feeling: "",
          completedAt: row.answer.completedAt,
          gradedAt: row.answer.gradedAt,
        },
      };
    },

    putImage(date, type, data) {
      const receivedAt = formatDateTime(clock.now());
      try {
        return inWriteTransaction(db, (): EssenceImageOutcome => {
          const contentId = findEssenceContentIdByDate(db, date);
          if (contentId === null) return { ok: false, reason: "no_set" };
          updateEssenceImage(db, contentId, type, data, receivedAt);
          return { ok: true, receivedAt };
        });
      } catch (error) {
        throw toDbError(error);
      }
    },

    putGrading(date, grades) {
      const gradedAt = formatDateTime(clock.now());
      try {
        return inWriteTransaction(db, (): EssenceGradingOutcome => {
          const row = findEssenceByDate(db, date);
          if (row === null) return { ok: false, reason: "no_set" };
          if (row.answer === null) return { ok: false, reason: "no_answer" };
          const numbers = new Set(
            (JSON.parse(row.problemsJson) as { no: number }[]).map(
              (problem) => problem.no,
            ),
          );
          if (grades.some((grade) => !numbers.has(grade.no))) {
            return { ok: false, reason: "unknown_problem" };
          }
          updateEssenceGrading(
            db,
            row.contentId,
            JSON.stringify(grades),
            gradedAt,
          );
          return { ok: true, gradedAt };
        });
      } catch (error) {
        throw toDbError(error);
      }
    },
  };
}
