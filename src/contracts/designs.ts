import { z } from "zod";

// 共有の型層 M10（DD-01 1.1、ADR-019）。デザインのリンク（CR-043）の形
// （`docs/api/openapi.yaml` の `PostDesignLinkBody`、`DesignLink`、`MarkDesignLinksAnalyzedBody`。
// DD-04 `postDesignLink`、`markDesignLinksAnalyzed`）と、URL の確かめ（DD-02 入力チェック C16）。
// 画面（M48）とサーバ（M11、M47）が同じ決まりで読む。

export const DESIGN_LINK_KINDS = [
  "site",
  "gallery",
  "components",
  "other",
] as const;
export type DesignLinkKind = (typeof DESIGN_LINK_KINDS)[number];

// 種類の画面の名前（BD-03 SCR-021 I03）。
export const DESIGN_LINK_KIND_LABELS: Record<DesignLinkKind, string> = {
  site: "サイト",
  gallery: "デザイン一覧",
  components: "コンポーネント一覧",
  other: "その他",
};

// 上限（BD-07 ENT-032）。文字（コードポイント）で数える。
export const DESIGN_URL_MAX_CHARS = 2048;
export const DESIGN_NOTE_MAX_CHARS = 500;
export const DESIGN_RESULT_NOTE_MAX_CHARS = 1000;
// 本文の `url` の上限（`openapi.yaml` の maxLength。形の確かめで断る大きさ）。
const DESIGN_URL_BODY_MAX_LENGTH = 4096;

const countChars = (text: string): number => [...text].length;

// 前後の空白を除いた URL が残せる形か（DD-02 FN-065 手順 2。C16）。
// `http://` か `https://` で始まり（大文字と小文字は区別しない）、2,048 文字まで、空白と改行を含まない。
export function isDesignUrl(trimmed: string): boolean {
  return (
    /^https?:\/\/\S+$/i.test(trimmed) &&
    countChars(trimmed) <= DESIGN_URL_MAX_CHARS
  );
}

export const postDesignLinkBodySchema = z
  .object({
    url: z.string().max(DESIGN_URL_BODY_MAX_LENGTH),
    note: z
      .string()
      .refine((note) => countChars(note) <= DESIGN_NOTE_MAX_CHARS)
      .optional(),
    kind: z.enum(DESIGN_LINK_KINDS).optional(),
  })
  .strict();

export type PostDesignLinkBody = z.infer<typeof postDesignLinkBodySchema>;

// `openapi.yaml` の `DesignLink`。
export const designLinkSchema = z.object({
  designId: z.number().int().min(1),
  url: z.string(),
  note: z.string(),
  kind: z.enum(DESIGN_LINK_KINDS).nullable(),
  createdAt: z.string(),
  analyzedAt: z.string().nullable(),
  detectedKind: z.enum(DESIGN_LINK_KINDS).nullable(),
  resultNote: z.string().nullable(),
});

export type DesignLink = z.infer<typeof designLinkSchema>;

// `postDesignLink` の応答（`openapi.yaml` の `PostDesignLinkResult`）。
export const postDesignLinkResultSchema = z.object({
  item: designLinkSchema,
  duplicate: z.boolean(),
});

export type PostDesignLinkResult = z.infer<typeof postDesignLinkResultSchema>;

// `listDesignLinks` の応答。
export const designLinkListSchema = z.object({
  items: z.array(designLinkSchema),
});

// `markDesignLinksAnalyzed` の本文（IF-021）。番号は重ならない。
export const markDesignLinksAnalyzedBodySchema = z
  .object({
    items: z
      .array(
        z
          .object({
            designId: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
            kind: z.enum(DESIGN_LINK_KINDS).optional(),
            resultNote: z
              .string()
              .refine(
                (note) => countChars(note) <= DESIGN_RESULT_NOTE_MAX_CHARS,
              )
              .optional(),
          })
          .strict(),
      )
      .min(1)
      .max(100)
      .refine(
        (items) =>
          new Set(items.map((item) => item.designId)).size === items.length,
      ),
  })
  .strict();

export type MarkDesignLinksAnalyzedBody = z.infer<
  typeof markDesignLinksAnalyzedBodySchema
>;

// 共有で届いた道の値から、URL の欄に入れる値を選ぶ（DD-02 FN-066 手順 5）。
// `url` があればその値、無ければ `text` の中の最初の `http://` か `https://` で始まる語、
// どちらも無ければ `title` が URL の形ならその値。どれも無ければ null。
export function pickSharedUrl(params: {
  url?: string | null;
  text?: string | null;
  title?: string | null;
}): string | null {
  const url = params.url?.trim() ?? "";
  if (url !== "") return url;
  const match = /https?:\/\/\S+/i.exec(params.text ?? "");
  if (match !== null) return match[0];
  const title = params.title?.trim() ?? "";
  if (isDesignUrl(title)) return title;
  return null;
}
