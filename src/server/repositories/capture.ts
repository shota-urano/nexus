import type { Database } from "../db/connection";

// ENT-023 書き残し（DD-03 `capture`）の読み書き（DD-01 M22。DD-02 FN-043、FN-044。CR-031）。

export interface CaptureRow {
  captureId: number;
  kind: string;
  bodyText: string;
  contentId: number | null;
  contentCopyJson: string | null;
  createdAt: string;
}

const placeholders = (values: readonly string[]): string =>
  values.map(() => "?").join(", ");

export function insertCaptureRow(
  db: Database,
  values: Omit<CaptureRow, "captureId"> & { conversationId: number | null },
): number {
  return Number(
    db
      .prepare(
        `INSERT INTO capture (kind, body_text, content_id, content_copy_json, created_at, conversation_id)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        values.kind,
        values.bodyText,
        values.contentId,
        values.contentCopyJson,
        values.createdAt,
        values.conversationId,
      ).lastInsertRowid,
  );
}

// まだ渡していない書き残しのうち、`kinds` の種類を古い順に `limit` 件まで（DD-02 FN-044 手順 2。CR-049）。
export function listPendingCaptureRows(
  db: Database,
  kinds: readonly string[],
  limit: number,
): CaptureRow[] {
  return db
    .prepare(
      `SELECT capture_id, kind, body_text, content_id, content_copy_json, created_at
         FROM capture WHERE taken_at IS NULL AND kind IN (${placeholders(kinds)}) ORDER BY capture_id LIMIT ?`,
    )
    .all(...kinds, limit)
    .map((row) => ({
      captureId: Number(row.capture_id),
      kind: String(row.kind),
      bodyText: String(row.body_text),
      contentId: row.content_id === null ? null : Number(row.content_id),
      contentCopyJson: (row.content_copy_json as string | null) ?? null,
      createdAt: String(row.created_at),
    }));
}

// 渡した日時を、`kinds` の種類でまだ空の行にだけ入れる（DD-02 FN-044 手順 3。CR-049）。入れた件数を返す。
export function markCaptureTaken(
  db: Database,
  captureId: number,
  kinds: readonly string[],
  takenAt: string,
): number {
  return Number(
    db
      .prepare(
        `UPDATE capture SET taken_at = ? WHERE capture_id = ? AND taken_at IS NULL AND kind IN (${placeholders(kinds)})`,
      )
      .run(takenAt, captureId, ...kinds).changes,
  );
}

// 書き残しに添える内容の見出しと種類と、ニュースなら元の記事の URL（DD-02 FN-043 手順 3）。
export function findCaptureContent(
  db: Database,
  contentId: number,
): { kind: string; title: string; url: string | null } | null {
  const row = db
    .prepare(
      `SELECT c.kind, c.title, a.source_url
         FROM content AS c LEFT JOIN article AS a ON a.content_id = c.content_id
        WHERE c.content_id = ?`,
    )
    .get(contentId);
  if (row === undefined) return null;
  return {
    kind: String(row.kind),
    title: String(row.title),
    url: (row.source_url as string | null) ?? null,
  };
}

// 会話があるか（DD-02 FN-043 手順 4。CR-032）。
export function conversationExists(
  db: Database,
  conversationId: number,
): boolean {
  return (
    db
      .prepare("SELECT 1 AS found FROM conversation WHERE conversation_id = ?")
      .get(conversationId) !== undefined
  );
}
