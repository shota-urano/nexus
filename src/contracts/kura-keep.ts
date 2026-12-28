import { z } from "zod";
import { CAPTURE_TEXT_MAX_CHARS } from "./capture";

// 共有の型層 M10（DD-01 1.1、ADR-019）。記事の画面のアイコンから蔵に入れる（CR-050）形
// （`docs/api/openapi.yaml` の `KuraKeep`、`PutKuraKeepBody`、`AddKuraKeepNoteBody`、`MarkKuraKeepsTakenBody`）。

// アイコンを置く内容の種類。1件ずつ開いて読む物だけにする（CR-050。理由は仕様書 16 の 11章）。
export const KURA_KEEP_KINDS = ["news", "research"] as const;

export const kuraKeepSchema = z.object({
  contentId: z.number().int().min(1),
  isKept: z.boolean(),
  // 古い順。取り消した後も残す（入れ直すと、また蔵に渡る）。
  notes: z.array(
    z.object({
      noteId: z.number().int().min(1),
      text: z.string(),
      createdAt: z.string(),
    }),
  ),
});
export type KuraKeep = z.infer<typeof kuraKeepSchema>;

export const putKuraKeepBodySchema = z.object({ isKept: z.boolean() }).strict();

// 一言は本人の文のまま残す。前後の空白も取らない。
export const addKuraKeepNoteBodySchema = z
  .object({
    text: z
      .string()
      .refine(
        (text) =>
          text.trim() !== "" && [...text].length <= CAPTURE_TEXT_MAX_CHARS,
      ),
  })
  .strict();

// 蔵の受け取り（IF-024）。渡された `key` と `revision` をそのまま返す。
export const markKuraKeepsTakenBodySchema = z
  .object({
    items: z
      .array(
        z
          .object({
            key: z.string().regex(/^[A-Za-z0-9_-]{16}$/),
            revision: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
          })
          .strict(),
      )
      .min(1)
      .max(100)
      .refine(
        (items) => new Set(items.map((item) => item.key)).size === items.length,
      ),
  })
  .strict();
