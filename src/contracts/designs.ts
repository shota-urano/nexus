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

// 種類の画面の名前（BD-03 SCR-021 I03。BD-07 4.2）。CR-044 で「サイト」「デザイン一覧」から直した（Q-165）。
export const DESIGN_LINK_KIND_LABELS: Record<DesignLinkKind, string> = {
  site: "詳細",
  gallery: "一覧",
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
  // そのリンクの解析結果の番号（CR-044）。無ければ null。
  entryId: z.number().int().min(1).nullable(),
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

// ---- デザインの解析結果（CR-044。IF-022、FN-068、FN-069） ----

export const DESIGN_ENTRY_SOURCES = ["nexus", "vogue"] as const;
export type DesignEntrySource = (typeof DESIGN_ENTRY_SOURCES)[number];

// 出どころの画面の名前（BD-07 4.2）。
export const DESIGN_ENTRY_SOURCE_LABELS: Record<DesignEntrySource, string> = {
  nexus: "あなたのリンク",
  vogue: "vogue が集めた",
};

// 道の件の名前（BD-06 IF-022 3.2。Q-161）。本人のリンクの分は `nexus-{designId}`。
export const DESIGN_ENTRY_KEY_PATTERN = /^[a-z0-9][a-z0-9._-]{0,99}$/;
export const NEXUS_ENTRY_KEY_PREFIX = "nexus-";
export const nexusEntryKey = (designId: number): string =>
  `${NEXUS_ENTRY_KEY_PREFIX}${designId}`;

// 上限（BD-07 ENT-033、BD-06 IF-022）。
export const DESIGN_ENTRY_MAX_BODY_BYTES = 512 * 1024;
export const DESIGN_SCREENSHOT_MAX_BYTES = 300 * 1024;
export const DESIGN_SCREENSHOT_TYPES = ["image/jpeg", "image/webp"] as const;
export type DesignScreenshotType = (typeof DESIGN_SCREENSHOT_TYPES)[number];
// 端末に返す一覧の数（DD-04 `listDesignEntries`）。
export const DESIGN_ENTRIES_PER_LIST = 3000;

const textWithin = (min: number, max: number) =>
  z.string().refine((text) => {
    const n = countChars(text);
    return n >= min && n <= max && text.trim() !== "";
  });

export const designTasteSchema = z
  .object({
    key: z.string().regex(/^[a-z0-9][a-z0-9-]{0,59}$/),
    name: textWithin(1, 40),
  })
  .strict();

export type DesignTaste = z.infer<typeof designTasteSchema>;

export const designPartSchema = z
  .object({
    name: textWithin(1, 60),
    note: z
      .string()
      .refine((note) => countChars(note) <= 200)
      .optional(),
  })
  .strict();

export type DesignPart = z.infer<typeof designPartSchema>;

// IF-022 の本文（`openapi.yaml` の `PutDesignEntryBody`。DD-02 C18）。
// 出どころと `designId` と件の名前の組は、道の値と合わせて入口（M11）で確かめる。
export const putDesignEntryBodySchema = z
  .object({
    source: z.enum(DESIGN_ENTRY_SOURCES),
    designId: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
    url: z.string().refine(isDesignUrl),
    title: textWithin(1, 200),
    kind: z.enum(DESIGN_LINK_KINDS),
    tastes: z
      .array(designTasteSchema)
      .min(1)
      .max(10)
      .refine(
        (tastes) =>
          new Set(tastes.map((taste) => taste.key)).size === tastes.length,
      ),
    summary: textWithin(1, 400),
    parts: z.array(designPartSchema).max(30),
    screenshot: z
      .object({
        type: z.enum(DESIGN_SCREENSHOT_TYPES),
        base64: z.string().max(Math.ceil(DESIGN_SCREENSHOT_MAX_BYTES / 3) * 4),
      })
      .strict()
      .optional(),
  })
  .strict();

export type PutDesignEntryBody = z.infer<typeof putDesignEntryBodySchema>;

// `openapi.yaml` の `DesignEntrySummary`。
export const designEntrySummarySchema = z.object({
  entryId: z.number().int().min(1),
  source: z.enum(DESIGN_ENTRY_SOURCES),
  designId: z.number().int().min(1).nullable(),
  url: z.string(),
  title: z.string(),
  kind: z.enum(DESIGN_LINK_KINDS),
  tastes: z.array(z.object({ key: z.string(), name: z.string() })),
  hasScreenshot: z.boolean(),
  receivedAt: z.string(),
  updatedAt: z.string(),
});

export type DesignEntrySummary = z.infer<typeof designEntrySummarySchema>;

export const designEntryTasteCountSchema = z.object({
  key: z.string(),
  name: z.string(),
  count: z.number().int().min(1),
});

export type DesignEntryTasteCount = z.infer<typeof designEntryTasteCountSchema>;

// `listDesignEntries` の応答（`DesignEntryList`）。
export const designEntryListSchema = z.object({
  items: z.array(designEntrySummarySchema),
  tastes: z.array(designEntryTasteCountSchema),
});

export type DesignEntryList = z.infer<typeof designEntryListSchema>;

// `getDesignEntry` の応答（`DesignEntryDetail`）。
export const designEntryDetailSchema = designEntrySummarySchema.extend({
  summary: z.string(),
  parts: z.array(z.object({ name: z.string(), note: z.string().optional() })),
  note: z.string().nullable(),
});

export type DesignEntryDetail = z.infer<typeof designEntryDetailSchema>;

// テイストを鍵ごとに数え、数の多い順（同じなら鍵の順）に並べる（DD-02 FN-069 手順 2）。
// 表示の名前は、その鍵が出てくる一番前の行（新しい順の並びなら一番新しい行）のもの。
export function countDesignTastes(
  items: readonly { tastes: readonly DesignTaste[] }[],
): DesignEntryTasteCount[] {
  const counts = new Map<string, DesignEntryTasteCount>();
  for (const item of items) {
    for (const taste of item.tastes) {
      const found = counts.get(taste.key);
      if (found === undefined) {
        counts.set(taste.key, { key: taste.key, name: taste.name, count: 1 });
      } else {
        found.count += 1;
      }
    }
  }
  return [...counts.values()].sort(
    (a, b) => b.count - a.count || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );
}

// ---- パーツ図鑑（CR-045。IF-023、FN-070、FN-071） ----
// vogue がパーツ（ヘッダー、料金表、ボタンなど）ごとに、日本語の名前、AI に指示するときの英語の名前、
// 一言の説明と、棚の実サイトから切り出した実例の画像を送る。本人は Designs の「パーツ図鑑」で見る。

export const DESIGN_PART_GROUPS = ["section", "element"] as const;
export type DesignPartGroup = (typeof DESIGN_PART_GROUPS)[number];

// まとまりの画面の名前（BD-03 SCR-021 O10。Q-167）。
export const DESIGN_PART_GROUP_LABELS: Record<DesignPartGroup, string> = {
  section: "区画",
  element: "部品",
};

// 道のパーツの名前（BD-06 IF-023 3.2。Q-166）。vogue の名前（例: `stickyHeader`）をそのまま使う。
export const DESIGN_PART_KEY_PATTERN = /^[a-z][a-zA-Z0-9-]{0,39}$/;
// 上限（BD-07 ENT-034、ENT-035、BD-06 IF-023）。画像は IF-022 と同じ 300 KiB まで、6枚まで。
export const DESIGN_PART_EXAMPLES_MAX = 6;
export const DESIGN_PART_MAX_BODY_BYTES = 2560 * 1024;

export const designPartExampleInputSchema = z
  .object({
    entryKey: z.string().regex(DESIGN_ENTRY_KEY_PATTERN),
    title: textWithin(1, 200),
    url: z.string().refine(isDesignUrl),
    image: z
      .object({
        type: z.enum(DESIGN_SCREENSHOT_TYPES),
        base64: z.string().max(Math.ceil(DESIGN_SCREENSHOT_MAX_BYTES / 3) * 4),
      })
      .strict(),
  })
  .strict();

// IF-023 の本文（`openapi.yaml` の `PutDesignPartBody`。DD-02 C19）。
export const putDesignPartBodySchema = z
  .object({
    nameJa: textWithin(1, 40),
    nameEn: textWithin(1, 60),
    description: textWithin(1, 200),
    group: z.enum(DESIGN_PART_GROUPS),
    order: z.number().int().min(0).max(999),
    examples: z
      .array(designPartExampleInputSchema)
      .min(1)
      .max(DESIGN_PART_EXAMPLES_MAX)
      .refine(
        (examples) =>
          new Set(examples.map((example) => example.entryKey)).size ===
          examples.length,
      ),
  })
  .strict();

export type PutDesignPartBody = z.infer<typeof putDesignPartBodySchema>;

// `openapi.yaml` の `DesignPartExample`。`entryId` は同じ件の名前の解析結果の番号（無ければ null）。
export const designPartExampleSchema = z.object({
  position: z.number().int().min(1).max(DESIGN_PART_EXAMPLES_MAX),
  entryKey: z.string(),
  entryId: z.number().int().min(1).nullable(),
  title: z.string(),
  url: z.string(),
});

export type DesignPartExample = z.infer<typeof designPartExampleSchema>;

// `openapi.yaml` の `DesignPartCatalogItem`。
export const designPartCatalogItemSchema = z.object({
  partKey: z.string(),
  nameJa: z.string(),
  nameEn: z.string(),
  description: z.string(),
  group: z.enum(DESIGN_PART_GROUPS),
  order: z.number().int(),
  updatedAt: z.string(),
  examples: z.array(designPartExampleSchema),
});

export type DesignPartCatalogItem = z.infer<typeof designPartCatalogItemSchema>;

// `listDesignParts` の応答（`DesignPartCatalog`）。
export const designPartCatalogSchema = z.object({
  items: z.array(designPartCatalogItemSchema),
});

export type DesignPartCatalog = z.infer<typeof designPartCatalogSchema>;
