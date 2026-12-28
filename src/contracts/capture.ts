import { z } from "zod";
import { questionTargetSchema } from "./chat";

// 共有の型層 M10（DD-01 1.1、ADR-019）。チャットからの書き残し（CR-031）の形
// （`docs/api/openapi.yaml` の `PostCaptureBody`、`Capture`。DD-04 `postCapture`）と、
// 入力の欄の文から書き残しのコマンドを読み分ける決まり（RD-03 R30）。画面（M06）とサーバ（M11、M18）が
// 同じ決まりで読む。

// `/try` と `/neta` は `/kura` にまとめた（CR-049）。候補には出さないが、打たれたら今までどおり受ける。
export const CAPTURE_KINDS = ["memo", "try", "neta", "kura"] as const;
export type CaptureKind = (typeof CAPTURE_KINDS)[number];

// 本人の文の上限（BD-07 ENT-023）。文字（コードポイント）で数える。
export const CAPTURE_TEXT_MAX_CHARS = 4000;

const countChars = (text: string): number => [...text].length;

// 文の先頭の空白の後が `/memo`、`/try`、`/neta`、`/kura` で、その後が空白か終わり。
const COMMAND_PATTERN = /^\s*\/(memo|try|neta|kura)(?=\s|$)([\s\S]*)$/;

export interface CaptureCommand {
  kind: CaptureKind;
  // コマンドの後の本人の文（前後の空白を除く）。空のこともある。
  text: string;
}

// 入力の欄の文が書き残しのコマンドのどれかで始まれば、その種類と文を返す。違えば null。
export function parseCaptureCommand(input: string): CaptureCommand | null {
  const match = COMMAND_PATTERN.exec(input);
  if (match === null) return null;
  return { kind: match[1] as CaptureKind, text: match[2].trim() };
}

export const postCaptureBodySchema = z
  .object({
    kind: z.enum(CAPTURE_KINDS),
    text: z
      .string()
      .refine(
        (text) =>
          text.trim() !== "" && countChars(text) <= CAPTURE_TEXT_MAX_CHARS,
      ),
    target: questionTargetSchema.optional(),
    // 残した会話（CR-032）。会話の中に出すための記録で、AI に渡す文脈には入れない。
    conversationId: z
      .number()
      .int()
      .min(1)
      .max(Number.MAX_SAFE_INTEGER)
      .optional(),
  })
  .strict();

export type PostCaptureBody = z.infer<typeof postCaptureBodySchema>;

// `postCapture` の応答（`openapi.yaml` の `Capture`）。
export const captureSchema = z.object({
  captureId: z.number().int().min(1),
  kind: z.enum(CAPTURE_KINDS),
  text: z.string(),
  createdAt: z.string(),
  contentTitle: z.string().nullable(),
});

export type Capture = z.infer<typeof captureSchema>;

// `markCapturesTaken` の本文（IF-013）。
export const markCapturesTakenBodySchema = z
  .object({
    captureIds: z
      .array(z.number().int().min(1).max(Number.MAX_SAFE_INTEGER))
      .min(1)
      .max(100)
      .refine((ids) => new Set(ids).size === ids.length),
  })
  .strict();
