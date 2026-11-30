import { countDueVocab } from "../repositories/vocab";
import { countUnreadAlerts } from "../repositories/notice";
import { latestBooksForHome } from "../books";
import { thinkingForHome } from "../thinking";
import type { Database } from "../db/connection";
import { inReadTransaction } from "../db/transaction";
import {
  countNewAndUnread,
  countUnreadResearch,
  countWritingReplies,
  findLatestEnglishForHome,
  hasRecentUnrecoveredFailure,
  listAcceptedSendersOn,
  listHomePicks,
} from "../repositories/home";
import {
  countAwaitingRestatement,
  findOldestWaitingConversationId,
} from "../repositories/memo-followup";
import {
  findLatestEssenceForHome,
  hasContentOn,
} from "../repositories/essence";
import type { Clock } from "../shared/clock";
import { formatDate, formatDateTime } from "../shared/datetime";

// ホームの表示のデータ（DD-01 M19。DD-02 FN-020）。読むだけで、データを変えない。
// 2つ以上の文で同じ時点の値を読むので、読むためのトランザクション（`BEGIN`）で読む（DD-05 1章）。
// 未着（BD-11 M01）と AI の失敗（BD-11 M02）もここで数える。

// ピックアップの件数（Q-037 の答え。`openapi.yaml` の `Home.picks` の `maxItems`）。
export const HOME_PICKS_LIMIT = 3;
// 未着を出し始める日本時間の時（NFR-022。BD-11 M01）。
export const MISSING_DELIVERY_FROM_HOUR = 7;
// 失敗を数える期間（Q-078 の答え。BD-11 M02）。
export const FAILURE_WINDOW_MS = 24 * 60 * 60 * 1000;

export type HomeNotice = "MSG-015" | "MSG-016" | "MSG-017" | "MSG-052";

// `openapi.yaml` の `Home`。
export interface Home {
  newCount: number;
  unreadCount: number;
  learning: {
    contentId: number;
    learningTheme: string;
    isCompleted: boolean;
  } | null;
  ai: {
    writingCount: number;
    hasFailure: boolean;
  };
  picks: {
    contentId: number;
    title: string;
    theme: string;
    imageUrl: string | null;
  }[];
  notices: HomeNotice[];
  // Research のカードに出す値（CR-020）。週報の未着は出さない（RD-03 R21）。
  research: {
    unreadCount: number;
  };
  // 本質のカードに出す値（CR-026）。一番新しい本質の教材。無ければ null。
  // ホームの「メモの続き」に出す、言い直し待ちの数と、押すと開く会話（一番古い言い直し待ち。CR-032）。
  memoFollowupCount: number;
  memoFollowupConversationId: number | null;
  // 読んでいない alert の知らせの数（ホームの上の知らせの行。CR-033。RD-03 R40）。
  noticeAlertCount: number;
  // 単語帳の復習の期日の語の数（ホームの English のカード。CR-034。V3 の答え）。
  vocabDueCount: number;
  // いちばん新しい月の Books と未選択の数（ホームの Books の行。CR-036。Q-139 の答え）。一覧が無ければ null。
  books: { contentId: number; month: string; undecidedCount: number } | null;
  // Thinking のカード（今日の種目と進み具合、持ち越し、土日か。CR-038。Q-151、Q-154 の答え）。
  thinking: ReturnType<typeof thinkingForHome>;
  essence: {
    contentId: number;
    unitTitle: string;
    isCompleted: boolean;
    isGraded: boolean;
  } | null;
}

export interface HomeView {
  // ホームに出す値（FN-020 手順 2〜7）。
  getHome(): Home;
}

// 日本時間の時（0〜23）。
function jstHour(at: Date): number {
  return Number(formatDateTime(at).slice(11, 13));
}

export function createHomeView(deps: { db: Database; clock: Clock }): HomeView {
  const { db, clock } = deps;

  return {
    getHome() {
      const now = clock.now();
      const today = formatDate(now);
      const failureSince = formatDateTime(
        new Date(now.getTime() - FAILURE_WINDOW_MS),
      );

      return inReadTransaction(db, () => {
        const counts = countNewAndUnread(db);
        const learning = findLatestEnglishForHome(db);
        const writingCount = countWritingReplies(db);
        const hasFailure = hasRecentUnrecoveredFailure(db, failureSince);
        const picks = listHomePicks(db, today, HOME_PICKS_LIMIT);
        const researchUnreadCount = countUnreadResearch(db);
        const essence = findLatestEssenceForHome(db);
        const memoFollowupCount = countAwaitingRestatement(db);
        const memoFollowupConversationId = findOldestWaitingConversationId(db);
        const noticeAlertCount = countUnreadAlerts(db);
        const vocabDueCount = countDueVocab(db, today);
        const books = latestBooksForHome(db);
        const thinking = thinkingForHome(db, now);

        const notices: HomeNotice[] = [];
        if (jstHour(now) >= MISSING_DELIVERY_FROM_HOUR) {
          const accepted = listAcceptedSendersOn(db, today);
          if (!accepted.has("brain-harness")) notices.push("MSG-015");
          // sharpen は英語と本質を同じ配信元で送るので、受け取りの記録でなく今日の内容で決める
          // （本質が届いて英語が届かない日に、英語の未着が消えないように。CR-026。BD-11 M01）。
          if (!hasContentOn(db, "english", today)) notices.push("MSG-016");
          if (!hasContentOn(db, "essence", today)) notices.push("MSG-052");
        }
        if (hasFailure) notices.push("MSG-017");

        return {
          newCount: counts.newCount,
          unreadCount: counts.unreadCount,
          learning,
          ai: { writingCount, hasFailure },
          picks,
          notices,
          research: { unreadCount: researchUnreadCount },
          essence,
          memoFollowupCount,
          memoFollowupConversationId,
          noticeAlertCount,
          vocabDueCount,
          books,
          thinking,
        };
      });
    },
  };
}
