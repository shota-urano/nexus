import { z } from "zod";
import { homeThinkingSchema } from "./thinking";

// 共有の型層 M10（DD-01 1.1、ADR-019）。ホームの表示の応答の形（`docs/api/openapi.yaml` の `Home`。
// DD-04 `getHome`、DD-02 FN-020）。

const URL_PATTERN = /^https?:\/\//;

const id = z.number().int().min(1);
const count = z.number().int().min(0);

// ホームのカードに出す知らせ（BD-09 1.1。MSG-015〜MSG-017、MSG-052。MSG-052 は CR-026）。
export const homeNoticeSchema = z.enum([
  "MSG-015",
  "MSG-016",
  "MSG-017",
  "MSG-052",
]);

export const homeSchema = z.object({
  newCount: count,
  unreadCount: count,
  learning: z
    .object({
      contentId: id,
      learningTheme: z.string(),
      isCompleted: z.boolean(),
    })
    .nullable(),
  ai: z.object({
    writingCount: count,
    hasFailure: z.boolean(),
  }),
  picks: z
    .array(
      z.object({
        contentId: id,
        title: z.string(),
        theme: z.string(),
        imageUrl: z.string().regex(URL_PATTERN).max(2048).nullable(),
      }),
    )
    .max(3),
  notices: z.array(homeNoticeSchema),
  // Research のカードに出す値（DD-02 FN-020。CR-020）。週報の未着は出さない。
  research: z.object({
    unreadCount: count,
  }),
  // 本質のカードに出す値（DD-02 FN-020。CR-026）。サーバは必ず送る（`openapi.yaml` で必須）が、
  // 画面は項目が無い応答を本質の教材が無いのと同じに扱う。
  essence: z
    .object({
      contentId: id,
      unitTitle: z.string(),
      isCompleted: z.boolean(),
      isGraded: z.boolean(),
    })
    .nullable()
    .optional(),
  // ホームの「メモの続き」に出す、言い直し待ちの数と、押すと開く会話（DD-02 FN-020。CR-032）。
  // サーバは必ず送る。
  memoFollowupCount: count.optional(),
  memoFollowupConversationId: z.number().int().min(1).nullable().optional(),
  // ホームの上の知らせの行に出す、読んでいない alert の知らせの数（DD-02 FN-020。CR-033）。サーバは必ず送る。
  noticeAlertCount: count.optional(),
  // ホームの English のカードに出す、単語帳の復習の期日の語の数（DD-02 FN-020。CR-034）。サーバは必ず送る。
  vocabDueCount: count.optional(),
  // ホームの Books の行（いちばん新しい月と未選択の数。DD-02 FN-020。CR-036）。サーバは必ず送る。
  books: z
    .object({
      contentId: id,
      month: z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/),
      undecidedCount: count,
    })
    .nullable()
    .optional(),
  // ホームの Thinking のカード（DD-02 FN-020。CR-038）。サーバは必ず送る。
  thinking: homeThinkingSchema.optional(),
});

export type HomeNotice = z.infer<typeof homeNoticeSchema>;
export type Home = z.infer<typeof homeSchema>;
export type HomePick = Home["picks"][number];
