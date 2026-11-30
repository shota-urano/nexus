import type {
  BookCandidate,
  BookKind,
  BookSelection,
  BookSelectionResult,
  BooksLane,
  BooksListDetail,
  BooksListPayload,
  BooksMonthSummary,
  BooksSelections,
} from "../../contracts/books";
import type { Database } from "../db/connection";
import { toDbError } from "../db/errors";
import { inReadTransaction, inWriteTransaction } from "../db/transaction";
import { searchIndexBody } from "../ingest";
import {
  type BookCandidateRow,
  findBookCandidate,
  findBooksList,
  findBooksListByMonth,
  findLatestBooksMonth,
  insertBooksList,
  listBookCandidates,
  listBookCandidatesInSentOrder,
  listBooksMonths,
  replaceBookCandidates,
  touchBooksList,
  updateBookSelection,
} from "../repositories/books";
import { findContentState } from "../repositories/content-state";
import { replaceSearchIndexRow } from "../repositories/search-index";
import type { Clock } from "../shared/clock";
import { formatDateTime } from "../shared/datetime";
import { NexusError } from "../shared/errors";

// Books（DD-01 M43。DD-02 FN-057〜FN-059、FN-020。CR-036）。
// sharpen が月に1回送る教材の候補の一覧を、内容の種類 books として残す。
// - 同じ月は置き換える。同じ候補の ID の本人の選択と選んだ日時は残し、送られなかった候補は消す（RD-03 R50）。
// - 選択はいつでも付け替えられ、未定（undecided）にも戻せる（RD-03 R51。Q-140 の答え）。
// - 受け取りの記録（ENT-010）と AI の実行は作らない。
// - Inbox と新着・未読の数には入れない（M17、M19。Q-136 の答え）。AI に質問と Explore の検索の対象にする。

export interface BooksReceived {
  contentId: number;
  created: boolean;
  candidates: number;
}

export interface Books {
  // 1回の送信を1つのトランザクションで残す（FN-057）。
  receive(payload: BooksListPayload): BooksReceived;
  // 月の新しい順（FN-058）。
  months(): BooksMonthSummary[];
  // 月の一覧の中身。無ければ NOT_FOUND を投げる（FN-058）。
  get(contentId: number): BooksListDetail;
  // 候補の選択を変える。無ければ NOT_FOUND を投げる（FN-058）。
  select(
    contentId: number,
    candidateId: string,
    selection: BookSelection,
  ): BookSelectionResult;
  // sharpen に返す選択。月が無ければ null（FN-059）。
  selections(month: string): BooksSelections | null;
}

// 見出しは「Books {年}年{月}月」（月は先頭の0を除く。DD-02 FN-057 手順 3）。
export function booksTitle(month: string): string {
  const [year, mon] = month.split("-");
  return `Books ${year}年${Number(mon)}月`;
}

// 検索の本文（DD-02 3章 P08）。候補ごとの書名、著者、理由。
export function booksSearchBody(
  candidates: readonly { title: string; author: string; reasonMd: string }[],
): string {
  return candidates
    .map((c) =>
      [c.title, c.author, c.reasonMd].filter((t) => t !== "").join("\n"),
    )
    .join("\n");
}

function toCandidate(row: BookCandidateRow): BookCandidate {
  return {
    id: row.key,
    title: row.title,
    author: row.author,
    year: row.year,
    kind: row.kind as BookKind,
    reasonMd: row.reasonMd,
    score: row.score,
    url: row.url,
    selection: row.selection as BookSelection,
    selectedAt: row.selectedAt,
  };
}

// 候補を、テーマの区分とテーマの名前の組ごとにまとめる（並びは読んだ順のまま。BD-03 SCR-019 3.2）。
export function groupCandidates(
  rows: readonly BookCandidateRow[],
): BooksListDetail["groups"] {
  const groups: BooksListDetail["groups"] = [];
  for (const row of rows) {
    const last = groups.at(-1);
    if (
      last !== undefined &&
      last.lane === row.lane &&
      last.theme === row.theme
    ) {
      last.candidates.push(toCandidate(row));
    } else {
      groups.push({
        lane: row.lane as BooksLane,
        theme: row.theme,
        candidates: [toCandidate(row)],
      });
    }
  }
  return groups;
}

export function createBooks(deps: { db: Database; clock: Clock }): Books {
  const { db, clock } = deps;
  const read = <T>(fn: () => T): T => {
    try {
      return inReadTransaction(db, fn);
    } catch (error) {
      throw toDbError(error);
    }
  };
  const write = <T>(fn: () => T): T => {
    try {
      return inWriteTransaction(db, fn);
    } catch (error) {
      if (error instanceof NexusError) throw error;
      throw toDbError(error);
    }
  };

  return {
    receive(payload) {
      const receivedAt = formatDateTime(clock.now());
      return write(() => {
        const title = booksTitle(payload.month);
        let created = false;
        let contentId = findBooksListByMonth(db, payload.month)?.contentId;
        if (contentId === undefined) {
          contentId = insertBooksList(db, {
            month: payload.month,
            title,
            targetDate: `${payload.month}-01`,
            receivedAt,
          });
          created = true;
        } else {
          touchBooksList(db, contentId, receivedAt);
        }
        let position = 0;
        const candidates = payload.groups.flatMap((group) =>
          group.candidates.map((c) => ({
            key: c.id,
            position: position++,
            lane: group.lane,
            theme: group.theme.trim(),
            title: c.title.trim(),
            author: (c.author ?? "").trim(),
            year: c.year ?? null,
            kind: c.kind,
            reasonMd: c.reasonMd,
            score: c.score ?? null,
            url: c.url ?? null,
          })),
        );
        replaceBookCandidates(db, contentId, candidates);
        replaceSearchIndexRow(
          db,
          contentId,
          searchIndexBody(title, booksSearchBody(candidates)),
        );
        return { contentId, created, candidates: candidates.length };
      });
    },

    months() {
      return read(() => listBooksMonths(db));
    },

    get(contentId) {
      return read(() => {
        const list = findBooksList(db, contentId);
        const state = findContentState(db, contentId);
        if (list === null || state === null) {
          throw new NexusError("NOT_FOUND", "Books の一覧が無い");
        }
        return {
          contentId,
          month: list.month,
          receivedAt: list.receivedAt,
          groups: groupCandidates(listBookCandidates(db, contentId)),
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

    select(contentId, candidateId, selection) {
      const now = formatDateTime(clock.now());
      return write(() => {
        const row = findBookCandidate(db, contentId, candidateId);
        if (row === null) {
          throw new NexusError("NOT_FOUND", "Books の候補が無い");
        }
        if (row.selection !== selection) {
          const selectedAt = selection === "undecided" ? null : now;
          updateBookSelection(
            db,
            contentId,
            candidateId,
            selection,
            selectedAt,
          );
          return { id: candidateId, selection, selectedAt };
        }
        return { id: candidateId, selection, selectedAt: row.selectedAt };
      });
    },

    selections(month) {
      return read(() => {
        const list = findBooksListByMonth(db, month);
        if (list === null) return null;
        return {
          month,
          selections: listBookCandidatesInSentOrder(db, list.contentId).map(
            (row) => ({
              id: row.key,
              lane: row.lane as BooksLane,
              selection: row.selection as BookSelection,
              selectedAt: row.selectedAt,
            }),
          ),
        };
      });
    },
  };
}

// ホームの Books の行（DD-02 FN-020）。M19 が読むトランザクションの中で呼ぶ。
export function latestBooksForHome(
  db: Database,
): { contentId: number; month: string; undecidedCount: number } | null {
  const row = findLatestBooksMonth(db);
  return row === null
    ? null
    : {
        contentId: row.contentId,
        month: row.month,
        undecidedCount: row.undecidedCount,
      };
}
