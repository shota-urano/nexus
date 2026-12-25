import { z } from "zod";
import { contentStateSchema } from "./news";

// 共有の型層 M10（DD-01 1.1、ADR-019）。知らせ（CR-033。ENT-025）の形
// （`docs/api/openapi.yaml` の `NoticeBatch`、`NoticeSummary`、`NoticeDetail`。DD-04、BD-06 IF-015 3.2）。
// 送り元の項目の形は、今の cerebellum の汎用口（`inbox_post.py`）の `slug`、`kind`、`title`、`bodyMd` に合わせる。
// 知らない項目（`options`、`payload` など）は読み捨てる。

// sharpen（学習セットの失敗）、se（/se が質問で止まったとき）は CR-037。kura-capture（蔵の取り込みの失敗）は CR-049。
export const NOTICE_SENDERS = [
  "vuln-watch",
  "brain-capture",
  "sharpen",
  "se",
  "kura-capture",
] as const;
export type NoticeSender = (typeof NOTICE_SENDERS)[number];

export const NOTICE_LEVELS = ["alert", "read"] as const;
export type NoticeLevel = (typeof NOTICE_LEVELS)[number];

// 危険度（任意。画面の表記は 緊急・高・中・小）。本文の4つの見出しは送り元への推奨で、NEXUS は Markdown のまま出す。
export const NOTICE_SEVERITIES = ["critical", "high", "medium", "low"] as const;
export type NoticeSeverity = (typeof NOTICE_SEVERITIES)[number];

export const NOTICE_ITEMS_MAX = 100;
export const NOTICE_SLUG_MAX_CHARS = 200;
export const NOTICE_TITLE_MAX_CHARS = 200;
export const NOTICE_BODY_MAX_CHARS = 100000;

const chars = (text: string): number => [...text].length;
const oneLine = (max: number) =>
  z
    .string()
    .refine(
      (text) =>
        text.trim() !== "" && chars(text) <= max && !/[\r\n]/.test(text),
    );

export const noticeItemSchema = z.object({
  slug: oneLine(NOTICE_SLUG_MAX_CHARS),
  kind: z.enum(NOTICE_LEVELS),
  title: oneLine(NOTICE_TITLE_MAX_CHARS),
  severity: z.enum(NOTICE_SEVERITIES).optional(),
  bodyMd: z
    .string()
    .refine((text) => chars(text) <= NOTICE_BODY_MAX_CHARS)
    .optional(),
});
export type NoticeItem = z.infer<typeof noticeItemSchema>;

// 送り元の本文（FN-049）。1〜100件。同じ送信の中で slug は重ならない。
export const noticeBatchSchema = z.object({
  items: z
    .array(noticeItemSchema)
    .min(1)
    .max(NOTICE_ITEMS_MAX)
    .refine((items) => new Set(items.map((i) => i.slug)).size === items.length),
});

// 一覧の1件（FN-050）。
export const noticeSummarySchema = z.object({
  contentId: z.number().int().min(1),
  sender: z.enum(NOTICE_SENDERS),
  level: z.enum(NOTICE_LEVELS),
  severity: z.enum(NOTICE_SEVERITIES).nullable(),
  title: z.string(),
  receivedAt: z.string(),
  isNew: z.boolean(),
  isRead: z.boolean(),
  isSaved: z.boolean(),
});
export type NoticeSummary = z.infer<typeof noticeSummarySchema>;

export const noticeListSchema = z.object({
  items: z.array(noticeSummarySchema),
});

// 中身（FN-050）。
export const noticeDetailSchema = z.object({
  contentId: z.number().int().min(1),
  sender: z.enum(NOTICE_SENDERS),
  level: z.enum(NOTICE_LEVELS),
  severity: z.enum(NOTICE_SEVERITIES).nullable(),
  title: z.string(),
  bodyMd: z.string(),
  firstReceivedAt: z.string(),
  receivedAt: z.string(),
  state: contentStateSchema,
});
export type NoticeDetail = z.infer<typeof noticeDetailSchema>;
