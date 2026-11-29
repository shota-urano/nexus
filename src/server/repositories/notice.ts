import type { Database } from "../db/connection";

// ENT-025 知らせ（DD-03 `notice`）と、その内容（`content` の種類 notice）の読み書き
// （DD-01 M22。DD-02 FN-049、FN-050、FN-020。CR-033）。

export const NOTICE_KIND = "notice";

export interface NoticeRow {
  contentId: number;
  sender: string;
  level: string;
  severity: string | null;
  title: string;
  bodyMd: string;
  firstReceivedAt: string;
  receivedAt: string;
}

export interface NoticeListRow {
  contentId: number;
  sender: string;
  level: string;
  severity: string | null;
  title: string;
  receivedAt: string;
  openedAt: string | null;
  isRead: boolean;
  isSaved: boolean;
}

// 同じ送り元の同じ slug の内容ID。無ければ null。
export function findNoticeContentId(
  db: Database,
  sender: string,
  slug: string,
): number | null {
  const row = db
    .prepare("SELECT content_id FROM notice WHERE sender = ? AND slug = ?")
    .get(sender, slug);
  return row === undefined ? null : Number(row.content_id);
}

// 知らせを作る。内容の受け取りの記録ID は空（受け取りの記録を作らない。DD-02 FN-049）。
export function insertNotice(
  db: Database,
  values: {
    sender: string;
    slug: string;
    level: string;
    severity: string | null;
    title: string;
    bodyMd: string;
    targetDate: string;
    receivedAt: string;
  },
): number {
  const contentId = Number(
    db
      .prepare(
        "INSERT INTO content (kind, title, target_date, received_at, delivery_id) VALUES (?, ?, ?, ?, NULL)",
      )
      .run(NOTICE_KIND, values.title, values.targetDate, values.receivedAt)
      .lastInsertRowid,
  );
  db.prepare(
    `INSERT INTO notice (content_id, sender, slug, level, severity, body_md, first_received_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    contentId,
    values.sender,
    values.slug,
    values.level,
    values.severity,
    values.bodyMd,
    values.receivedAt,
  );
  return contentId;
}

// 同じ slug の知らせを置き換える。内容ID、最初に届いた日時、既読と保存は変えない（RD-03 R39）。
export function replaceNotice(
  db: Database,
  contentId: number,
  values: {
    level: string;
    severity: string | null;
    title: string;
    bodyMd: string;
    targetDate: string;
    receivedAt: string;
  },
): void {
  db.prepare(
    "UPDATE content SET title = ?, target_date = ?, received_at = ? WHERE content_id = ?",
  ).run(values.title, values.targetDate, values.receivedAt, contentId);
  db.prepare(
    "UPDATE notice SET level = ?, severity = ?, body_md = ? WHERE content_id = ?",
  ).run(values.level, values.severity, values.bodyMd, contentId);
}

// 知らせを届いた日時の新しい順に `limit` 件まで（FN-050）。
export function listNoticeRows(db: Database, limit: number): NoticeListRow[] {
  return db
    .prepare(
      `SELECT n.content_id, n.sender, n.level, n.severity, c.title, c.received_at,
              s.opened_at, COALESCE(s.is_read, 0) AS is_read, COALESCE(s.is_saved, 0) AS is_saved
         FROM notice AS n
         JOIN content AS c ON c.content_id = n.content_id
         LEFT JOIN content_state AS s ON s.content_id = n.content_id
        ORDER BY c.received_at DESC, n.content_id DESC LIMIT ?`,
    )
    .all(limit)
    .map((row) => ({
      contentId: Number(row.content_id),
      sender: String(row.sender),
      level: String(row.level),
      severity: (row.severity as string | null) ?? null,
      title: String(row.title),
      receivedAt: String(row.received_at),
      openedAt: (row.opened_at as string | null) ?? null,
      isRead: Number(row.is_read) === 1,
      isSaved: Number(row.is_saved) === 1,
    }));
}

export function findNoticeRow(
  db: Database,
  contentId: number,
): NoticeRow | null {
  const row = db
    .prepare(
      `SELECT n.content_id, n.sender, n.level, n.severity, c.title, n.body_md, n.first_received_at, c.received_at
         FROM notice AS n JOIN content AS c ON c.content_id = n.content_id
        WHERE n.content_id = ?`,
    )
    .get(contentId);
  if (row === undefined) return null;
  return {
    contentId: Number(row.content_id),
    sender: String(row.sender),
    level: String(row.level),
    severity: (row.severity as string | null) ?? null,
    title: String(row.title),
    bodyMd: String(row.body_md),
    firstReceivedAt: String(row.first_received_at),
    receivedAt: String(row.received_at),
  };
}

// 読んでいない alert の数（FN-020 のホームの知らせの行。RD-03 R40）。
export function countUnreadAlerts(db: Database): number {
  return Number(
    (
      db
        .prepare(
          `SELECT COUNT(*) AS n FROM notice AS n
             LEFT JOIN content_state AS s ON s.content_id = n.content_id
            WHERE n.level = 'alert' AND COALESCE(s.is_read, 0) = 0`,
        )
        .get() as { n: number }
    ).n,
  );
}
