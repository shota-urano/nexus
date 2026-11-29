import type { Database } from "../db/connection";

// ENT-024 メモの続き（DD-03 `memo_followup`）の読み書き（DD-01 M22。DD-02 FN-043、FN-045〜FN-048、FN-022。CR-032）。

export interface MemoFollowupRow {
  captureId: number;
  memoText: string;
  contentCopyJson: string | null;
  createdAt: string;
  state: string;
  candidatesJson: string | null;
  restatementText: string | null;
  noConcept: boolean;
  restatedAt: string | null;
  restatementTakenAt: string | null;
  recallsJson: string | null;
  draftMd: string | null;
  completedAt: string | null;
}

const COLUMNS = `f.capture_id, c.body_text, c.content_copy_json, c.created_at, f.state,
  f.candidates_json, f.restatement_text, f.no_concept, f.restated_at,
  f.restatement_taken_at, f.recalls_json, f.draft_md, f.completed_at`;

function toRow(row: Record<string, unknown>): MemoFollowupRow {
  const text = (value: unknown) => (value as string | null) ?? null;
  return {
    captureId: Number(row.capture_id),
    memoText: String(row.body_text),
    contentCopyJson: text(row.content_copy_json),
    createdAt: String(row.created_at),
    state: String(row.state),
    candidatesJson: text(row.candidates_json),
    restatementText: text(row.restatement_text),
    noConcept: Number(row.no_concept) === 1,
    restatedAt: text(row.restated_at),
    restatementTakenAt: text(row.restatement_taken_at),
    recallsJson: text(row.recalls_json),
    draftMd: text(row.draft_md),
    completedAt: text(row.completed_at),
  };
}

export function insertMemoFollowupRow(db: Database, captureId: number): void {
  db.prepare(
    "INSERT INTO memo_followup (capture_id, state) VALUES (?, 'awaiting_candidates')",
  ).run(captureId);
}

export function findMemoFollowupRow(
  db: Database,
  captureId: number,
): MemoFollowupRow | null {
  const row = db
    .prepare(
      `SELECT ${COLUMNS} FROM memo_followup AS f JOIN capture AS c ON c.capture_id = f.capture_id
        WHERE f.capture_id = ?`,
    )
    .get(captureId);
  return row === undefined ? null : toRow(row);
}

// 完了していないものと、`doneSince` より後に完了したものを、書いた日時の新しい順に（FN-045）。
export function listVisibleMemoFollowupRows(
  db: Database,
  doneSince: string,
  limit: number,
): MemoFollowupRow[] {
  return db
    .prepare(
      `SELECT ${COLUMNS} FROM memo_followup AS f JOIN capture AS c ON c.capture_id = f.capture_id
        WHERE f.state <> 'done' OR f.completed_at > ?
        ORDER BY c.capture_id DESC LIMIT ?`,
    )
    .all(doneSince, limit)
    .map(toRow);
}

// まだ受け取られていない言い直しを、言い直した日時の古い順に（FN-048）。
export function listPendingRestatementRows(
  db: Database,
  limit: number,
): MemoFollowupRow[] {
  return db
    .prepare(
      `SELECT ${COLUMNS} FROM memo_followup AS f JOIN capture AS c ON c.capture_id = f.capture_id
        WHERE f.state = 'awaiting_recall' AND f.restatement_taken_at IS NULL
        ORDER BY f.restated_at, f.capture_id LIMIT ?`,
    )
    .all(limit)
    .map(toRow);
}

export function updateCandidates(
  db: Database,
  captureId: number,
  candidatesJson: string,
  at: string,
): void {
  db.prepare(
    `UPDATE memo_followup SET state = 'awaiting_restatement', candidates_json = ?, candidates_at = ?
      WHERE capture_id = ?`,
  ).run(candidatesJson, at, captureId);
}

export function updateRestatement(
  db: Database,
  captureId: number,
  text: string | null,
  at: string,
): void {
  db.prepare(
    `UPDATE memo_followup SET state = 'awaiting_recall', restatement_text = ?, no_concept = ?,
       restated_at = ? WHERE capture_id = ?`,
  ).run(text, text === null ? 1 : 0, at, captureId);
}

export function markRestatementTaken(
  db: Database,
  captureId: number,
  at: string,
): number {
  return Number(
    db
      .prepare(
        `UPDATE memo_followup SET restatement_taken_at = ?
          WHERE capture_id = ? AND state = 'awaiting_recall' AND restatement_taken_at IS NULL`,
      )
      .run(at, captureId).changes,
  );
}

export function updateRecall(
  db: Database,
  captureId: number,
  recallsJson: string,
  draftMd: string | null,
  at: string,
): void {
  db.prepare(
    `UPDATE memo_followup SET state = 'done', recalls_json = ?, draft_md = ?, completed_at = ?
      WHERE capture_id = ?`,
  ).run(recallsJson, draftMd, at, captureId);
}

// 完了から30日を過ぎた下書きの文を消す（FN-022。CR-032）。消した件数を返す。
export function clearDraftsCompletedBefore(
  db: Database,
  before: string,
): number {
  return Number(
    db
      .prepare(
        "UPDATE memo_followup SET draft_md = NULL WHERE draft_md IS NOT NULL AND completed_at < ?",
      )
      .run(before).changes,
  );
}

// 言い直し待ちの数（FN-020 のホームの Inbox のカード）。
export function countAwaitingRestatement(db: Database): number {
  return Number(
    (
      db
        .prepare(
          "SELECT COUNT(*) AS n FROM memo_followup WHERE state = 'awaiting_restatement'",
        )
        .get() as { n: number }
    ).n,
  );
}
