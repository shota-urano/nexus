import type { Database } from "../db/connection";

// ENT-036 蔵に入れた内容（`kura_keep`）と ENT-037 その一言（`kura_keep_note`）の読み書き（DD-01 M22。CR-050）。

export interface KuraKeepRow {
  contentId: number;
  keepKey: string;
  contentCopyJson: string;
  isKept: boolean;
  keptAt: string;
  revision: number;
}

export interface KuraKeepNoteRow {
  noteId: number;
  text: string;
  createdAt: string;
}

type Row = Record<string, unknown>;

const toKeep = (row: Row): KuraKeepRow => ({
  contentId: Number(row.content_id),
  keepKey: String(row.keep_key),
  contentCopyJson: String(row.content_copy_json),
  isKept: Number(row.is_kept) === 1,
  keptAt: String(row.kept_at),
  revision: Number(row.revision),
});

export function findKuraKeep(
  db: Database,
  contentId: number,
): KuraKeepRow | null {
  const row = db
    .prepare("SELECT * FROM kura_keep WHERE content_id = ?")
    .get(contentId);
  return row === undefined ? null : toKeep(row);
}

export function insertKuraKeep(
  db: Database,
  values: Pick<
    KuraKeepRow,
    "contentId" | "keepKey" | "contentCopyJson" | "keptAt"
  >,
): void {
  db.prepare(
    `INSERT INTO kura_keep (content_id, keep_key, content_copy_json, is_kept, kept_at, revision)
     VALUES (?, ?, ?, 1, ?, 1)`,
  ).run(
    values.contentId,
    values.keepKey,
    values.contentCopyJson,
    values.keptAt,
  );
}

// 入れ直すか取り消す。入れ直したときだけ、入れた日時を今にする。
export function updateKuraKeep(
  db: Database,
  contentId: number,
  isKept: boolean,
  now: string,
): void {
  db.prepare(
    `UPDATE kura_keep SET is_kept = ?, kept_at = CASE WHEN ? = 1 THEN ? ELSE kept_at END,
            revision = revision + 1 WHERE content_id = ?`,
  ).run(isKept ? 1 : 0, isKept ? 1 : 0, now, contentId);
}

export function listKuraKeepNotes(
  db: Database,
  contentId: number,
): KuraKeepNoteRow[] {
  return db
    .prepare(
      "SELECT note_id, body_text, created_at FROM kura_keep_note WHERE content_id = ? ORDER BY note_id",
    )
    .all(contentId)
    .map((row) => ({
      noteId: Number(row.note_id),
      text: String(row.body_text),
      createdAt: String(row.created_at),
    }));
}

// 一言を足し、版を進める。同じ一言がもうあれば何も変えない。
export function insertKuraKeepNote(
  db: Database,
  contentId: number,
  text: string,
  now: string,
): void {
  const added = db
    .prepare(
      `INSERT INTO kura_keep_note (content_id, body_text, created_at) VALUES (?, ?, ?)
       ON CONFLICT (content_id, body_text) DO NOTHING`,
    )
    .run(contentId, text, now).changes;
  if (Number(added) > 0) {
    db.prepare(
      "UPDATE kura_keep SET revision = revision + 1 WHERE content_id = ?",
    ).run(contentId);
  }
}

// まだ渡していない変更のある行を、内容の順に `limit` 件まで。1度も渡さないうちに取り消した物は含めない。
export function listPendingKuraKeeps(
  db: Database,
  limit: number,
): KuraKeepRow[] {
  return db
    .prepare(
      `SELECT * FROM kura_keep
        WHERE revision > taken_revision AND (is_kept = 1 OR handed_revision > 0)
        ORDER BY kept_at, content_id LIMIT ?`,
    )
    .all(limit)
    .map(toKeep);
}

export function markKuraKeepHanded(db: Database, contentId: number): void {
  db.prepare(
    "UPDATE kura_keep SET handed_revision = revision WHERE content_id = ?",
  ).run(contentId);
}

// 受け取った版を残す。渡していない版、もう受け取った版、無い名前では何も変えない。変えた件数を返す。
export function markKuraKeepTaken(
  db: Database,
  keepKey: string,
  revision: number,
): number {
  return Number(
    db
      .prepare(
        `UPDATE kura_keep SET taken_revision = ?
          WHERE keep_key = ? AND taken_revision < ? AND handed_revision >= ?`,
      )
      .run(revision, keepKey, revision, revision).changes,
  );
}
