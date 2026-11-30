import type {
  NoticeDetail,
  NoticeItem,
  NoticeLevel,
  NoticeSender,
  NoticeSeverity,
  NoticeSummary,
} from "../../contracts/notice";
import type { Database } from "../db/connection";
import { toDbError } from "../db/errors";
import { inReadTransaction, inWriteTransaction } from "../db/transaction";
import { searchIndexBody } from "../ingest";
import { findContentState } from "../repositories/content-state";
import {
  countUnreadAlerts,
  findNoticeContentId,
  findNoticeRow,
  insertNotice,
  listNoticeRows,
  replaceNotice,
} from "../repositories/notice";
import { replaceSearchIndexRow } from "../repositories/search-index";
import type { Clock } from "../shared/clock";
import { formatDate, formatDateTime } from "../shared/datetime";
import { NexusError } from "../shared/errors";

// 知らせ（DD-01 M39。DD-02 FN-049、FN-050。CR-033）。
// 送り元（vuln-watch、brain-capture、sharpen、se、dev-run。後の3つは CR-037）の知らせを内容の種類 notice として残す。一覧、Inbox、Explore、Library、
// 既読と保存、AI に質問は、ほかの種類と同じ共通の仕組みを使う。
// - 同じ送り元の同じ slug は置き換える。内容ID、最初に届いた日時、既読と保存は残す（RD-03 R39）。
// - 記事の関係の判定はしない。AI の待ち行列（M20）を呼ばない（RD-03 R41）。
// - 受け取りの記録（ENT-010）は作らない（新着0件の回は送り元が送らない。Q-F2 の答え）。

// 一覧に出す数の上限（古いものは Explore と Library で探す）。
export const NOTICES_LIMIT = 100;

export interface NoticeReceived {
  created: number;
  replaced: number;
}

export interface Notices {
  // 1回の送信を1つのトランザクションで残す（FN-049）。
  receive(sender: NoticeSender, items: NoticeItem[]): NoticeReceived;
  list(): NoticeSummary[];
  // 中身。無ければ NOT_FOUND を投げる。
  get(contentId: number): NoticeDetail;
  countUnreadAlerts(): number;
}

export function createNotices(deps: { db: Database; clock: Clock }): Notices {
  const { db, clock } = deps;
  const read = <T>(fn: () => T): T => {
    try {
      return inReadTransaction(db, fn);
    } catch (error) {
      throw toDbError(error);
    }
  };

  return {
    receive(sender, items) {
      const now = clock.now();
      const receivedAt = formatDateTime(now);
      const targetDate = formatDate(now);
      try {
        return inWriteTransaction(db, () => {
          let created = 0;
          let replaced = 0;
          for (const item of items) {
            const title = item.title.trim();
            const bodyMd = item.bodyMd ?? "";
            const values = {
              level: item.kind,
              severity: item.severity ?? null,
              title,
              bodyMd,
              targetDate,
              receivedAt,
            };
            let contentId = findNoticeContentId(db, sender, item.slug);
            if (contentId === null) {
              contentId = insertNotice(db, {
                ...values,
                sender,
                slug: item.slug,
              });
              created += 1;
            } else {
              replaceNotice(db, contentId, values);
              replaced += 1;
            }
            replaceSearchIndexRow(
              db,
              contentId,
              searchIndexBody(title, bodyMd),
            );
          }
          return { created, replaced };
        });
      } catch (error) {
        throw toDbError(error);
      }
    },

    list() {
      return read(() =>
        listNoticeRows(db, NOTICES_LIMIT).map((row) => ({
          contentId: row.contentId,
          sender: row.sender as NoticeSender,
          level: row.level as NoticeLevel,
          severity: row.severity as NoticeSeverity | null,
          title: row.title,
          receivedAt: row.receivedAt,
          isNew: row.openedAt === null,
          isRead: row.isRead,
          isSaved: row.isSaved,
        })),
      );
    },

    get(contentId) {
      return read(() => {
        const row = findNoticeRow(db, contentId);
        const state = findContentState(db, contentId);
        if (row === null || state === null) {
          throw new NexusError("NOT_FOUND", "知らせが無い");
        }
        return {
          contentId: row.contentId,
          sender: row.sender as NoticeSender,
          level: row.level as NoticeLevel,
          severity: row.severity as NoticeSeverity | null,
          title: row.title,
          bodyMd: row.bodyMd,
          firstReceivedAt: row.firstReceivedAt,
          receivedAt: row.receivedAt,
          state: {
            contentId,
            isNew: state.openedAt === null,
            isRead: state.isRead,
            isSaved: state.isSaved,
            savedAt: state.savedAt,
          },
        };
      });
    },

    countUnreadAlerts() {
      return read(() => countUnreadAlerts(db));
    },
  };
}
