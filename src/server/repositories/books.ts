import type { Database } from "../db/connection";

// ENT-028 教材の候補の一覧（DD-03 `books_list`）と ENT-029 教材の候補（`books_candidate`）と、その内容
// （`content` の種類 books）の読み書き（DD-01 M22。DD-02 FN-057〜FN-059、FN-020。CR-036）。

export const BOOKS_KIND = "books";

export interface BooksListRow {
  contentId: number;
  month: string;
  title: string;
  receivedAt: string;
  firstReceivedAt: string;
}

export interface BooksMonthRow {
  contentId: number;
  month: string;
  candidateCount: number;
  undecidedCount: number;
}

export interface BookCandidateRow {
  key: string;
  position: number;
  lane: string;
  theme: string;
  title: string;
  author: string;
  year: number | null;
  kind: string;
  reasonMd: string;
  score: number | null;
  url: string | null;
  selection: string;
  selectedAt: string | null;
}

export interface BookCandidateValues {
  key: string;
  position: number;
  lane: string;
  theme: string;
  title: string;
  author: string;
  year: number | null;
  kind: string;
  reasonMd: string;
  score: number | null;
  url: string | null;
}

function toListRow(row: Record<string, unknown>): BooksListRow {
  return {
    contentId: Number(row.content_id),
    month: row.month as string,
    title: row.title as string,
    receivedAt: row.received_at as string,
    firstReceivedAt: row.first_received_at as string,
  };
}

function toCandidateRow(row: Record<string, unknown>): BookCandidateRow {
  return {
    key: row.candidate_key as string,
    position: Number(row.position),
    lane: row.lane as string,
    theme: row.theme as string,
    title: row.title as string,
    author: row.author as string,
    year: row.published_year === null ? null : Number(row.published_year),
    kind: row.kind as string,
    reasonMd: row.reason_md as string,
    score: row.score === null ? null : Number(row.score),
    url: (row.url as string | null) ?? null,
    selection: row.selection as string,
    selectedAt: (row.selected_at as string | null) ?? null,
  };
}

const LIST_COLUMNS = `b.content_id AS content_id, b.month AS month, b.first_received_at AS first_received_at,
       c.title AS title, c.received_at AS received_at`;

export function findBooksListByMonth(
  db: Database,
  month: string,
): BooksListRow | null {
  const row = db
    .prepare(
      `SELECT ${LIST_COLUMNS}
         FROM books_list AS b JOIN content AS c ON c.content_id = b.content_id
        WHERE b.month = ?`,
    )
    .get(month);
  return row === undefined ? null : toListRow(row);
}

export function findBooksList(
  db: Database,
  contentId: number,
): BooksListRow | null {
  const row = db
    .prepare(
      `SELECT ${LIST_COLUMNS}
         FROM books_list AS b JOIN content AS c ON c.content_id = b.content_id
        WHERE b.content_id = ?`,
    )
    .get(contentId);
  return row === undefined ? null : toListRow(row);
}

// 一覧を作る。内容の受け取りの記録ID は空（受け取りの記録を作らない。DD-02 FN-057）。
export function insertBooksList(
  db: Database,
  values: {
    month: string;
    title: string;
    targetDate: string;
    receivedAt: string;
  },
): number {
  const contentId = Number(
    db
      .prepare(
        "INSERT INTO content (kind, title, target_date, received_at, delivery_id) VALUES (?, ?, ?, ?, NULL)",
      )
      .run(BOOKS_KIND, values.title, values.targetDate, values.receivedAt)
      .lastInsertRowid,
  );
  db.prepare(
    "INSERT INTO books_list (content_id, month, first_received_at) VALUES (?, ?, ?)",
  ).run(contentId, values.month, values.receivedAt);
  return contentId;
}

// 同じ月の送り直し。届いた日時だけを変える（見出しと対象日は月で決まるので変わらない）。
export function touchBooksList(
  db: Database,
  contentId: number,
  receivedAt: string,
): void {
  db.prepare("UPDATE content SET received_at = ? WHERE content_id = ?").run(
    receivedAt,
    contentId,
  );
}

// 一覧の候補を送られた並びに置き換える。同じ候補の ID の選択と選んだ日時は残し、
// 送られなかった候補は消す（RD-03 R50）。
export function replaceBookCandidates(
  db: Database,
  contentId: number,
  candidates: readonly BookCandidateValues[],
): void {
  const keys = candidates.map((candidate) => candidate.key);
  const existing = new Set(
    db
      .prepare("SELECT candidate_key FROM books_candidate WHERE content_id = ?")
      .all(contentId)
      .map((row) => row.candidate_key as string),
  );
  for (const key of existing) {
    if (!keys.includes(key)) {
      db.prepare(
        "DELETE FROM books_candidate WHERE content_id = ? AND candidate_key = ?",
      ).run(contentId, key);
    }
  }
  const update = db.prepare(
    `UPDATE books_candidate
        SET position = ?, lane = ?, theme = ?, title = ?, author = ?, published_year = ?,
            kind = ?, reason_md = ?, score = ?, url = ?
      WHERE content_id = ? AND candidate_key = ?`,
  );
  const insert = db.prepare(
    `INSERT INTO books_candidate
       (content_id, candidate_key, position, lane, theme, title, author, published_year,
        kind, reason_md, score, url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const c of candidates) {
    const values = [
      c.lane,
      c.theme,
      c.title,
      c.author,
      c.year,
      c.kind,
      c.reasonMd,
      c.score,
      c.url,
    ] as const;
    if (existing.has(c.key)) {
      update.run(c.position, ...values, contentId, c.key);
    } else {
      insert.run(contentId, c.key, c.position, ...values);
    }
  }
}

// 候補を Essence（liberal）を先、English（en）を後、送られた順に読む。
export function listBookCandidates(
  db: Database,
  contentId: number,
): BookCandidateRow[] {
  return db
    .prepare(
      `SELECT candidate_key, position, lane, theme, title, author, published_year, kind,
              reason_md, score, url, selection, selected_at
         FROM books_candidate
        WHERE content_id = ?
        ORDER BY CASE lane WHEN 'liberal' THEN 0 ELSE 1 END, position`,
    )
    .all(contentId)
    .map(toCandidateRow);
}

// 候補を送られた順（`position` の順）に読む。sharpen に返す選択（FN-059。IF-018）で使う。
export function listBookCandidatesInSentOrder(
  db: Database,
  contentId: number,
): BookCandidateRow[] {
  return db
    .prepare(
      `SELECT candidate_key, position, lane, theme, title, author, published_year, kind,
              reason_md, score, url, selection, selected_at
         FROM books_candidate
        WHERE content_id = ?
        ORDER BY position`,
    )
    .all(contentId)
    .map(toCandidateRow);
}

export function findBookCandidate(
  db: Database,
  contentId: number,
  key: string,
): BookCandidateRow | null {
  const row = db
    .prepare(
      `SELECT candidate_key, position, lane, theme, title, author, published_year, kind,
              reason_md, score, url, selection, selected_at
         FROM books_candidate
        WHERE content_id = ? AND candidate_key = ?`,
    )
    .get(contentId, key);
  return row === undefined ? null : toCandidateRow(row);
}

export function updateBookSelection(
  db: Database,
  contentId: number,
  key: string,
  selection: string,
  selectedAt: string | null,
): void {
  db.prepare(
    "UPDATE books_candidate SET selection = ?, selected_at = ? WHERE content_id = ? AND candidate_key = ?",
  ).run(selection, selectedAt, contentId, key);
}

const MONTH_COLUMNS = `b.content_id AS content_id, b.month AS month,
       (SELECT COUNT(*) FROM books_candidate AS k WHERE k.content_id = b.content_id) AS candidate_count,
       (SELECT COUNT(*) FROM books_candidate AS k
         WHERE k.content_id = b.content_id AND k.selection = 'undecided') AS undecided_count`;

function toMonthRow(row: Record<string, unknown>): BooksMonthRow {
  return {
    contentId: Number(row.content_id),
    month: row.month as string,
    candidateCount: Number(row.candidate_count),
    undecidedCount: Number(row.undecided_count),
  };
}

// 月の新しい順に全部（年に12件なので続きを持たない。DD-02 FN-058 手順 2）。
export function listBooksMonths(db: Database): BooksMonthRow[] {
  return db
    .prepare(
      `SELECT ${MONTH_COLUMNS} FROM books_list AS b ORDER BY b.month DESC`,
    )
    .all()
    .map(toMonthRow);
}

// いちばん新しい月（ホームの Books の行。DD-02 FN-020）。無ければ null。
export function findLatestBooksMonth(db: Database): BooksMonthRow | null {
  const row = db
    .prepare(
      `SELECT ${MONTH_COLUMNS} FROM books_list AS b ORDER BY b.month DESC LIMIT 1`,
    )
    .get();
  return row === undefined ? null : toMonthRow(row);
}
