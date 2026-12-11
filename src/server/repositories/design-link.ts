import type { Database } from "../db/connection";

// ENT-032 デザインのリンク（DD-03 `design_link`）の読み書き（DD-01 M22。DD-02 FN-065〜FN-067。CR-043）。

// 種類の値（DD-03 `design_link` の検査制約。M10 の `DesignLinkKind` と同じ値）。
export type DesignLinkKindValue = "site" | "gallery" | "components" | "other";

export interface DesignLinkRow {
  designId: number;
  url: string;
  note: string;
  kind: DesignLinkKindValue | null;
  createdAt: string;
  analyzedAt: string | null;
  detectedKind: DesignLinkKindValue | null;
  resultNote: string | null;
}

const COLUMNS =
  "design_id, url, note, kind, created_at, analyzed_at, detected_kind, result_note";

function toDesignLink(row: Record<string, unknown>): DesignLinkRow {
  return {
    designId: Number(row.design_id),
    url: String(row.url),
    note: String(row.note),
    kind: (row.kind as DesignLinkKindValue | null) ?? null,
    createdAt: String(row.created_at),
    analyzedAt: (row.analyzed_at as string | null) ?? null,
    detectedKind: (row.detected_kind as DesignLinkKindValue | null) ?? null,
    resultNote: (row.result_note as string | null) ?? null,
  };
}

// URL で1行を読む（DD-02 FN-065 手順 3）。
export function findDesignLinkByUrl(
  db: Database,
  url: string,
): DesignLinkRow | null {
  const row = db
    .prepare(`SELECT ${COLUMNS} FROM design_link WHERE url = ?`)
    .get(url);
  return row === undefined ? null : toDesignLink(row);
}

export function insertDesignLinkRow(
  db: Database,
  values: {
    url: string;
    note: string;
    kind: DesignLinkKindValue | null;
    createdAt: string;
  },
): number {
  return Number(
    db
      .prepare(
        "INSERT INTO design_link (url, note, kind, created_at) VALUES (?, ?, ?, ?)",
      )
      .run(values.url, values.note, values.kind, values.createdAt)
      .lastInsertRowid,
  );
}

export function findDesignLinkById(
  db: Database,
  designId: number,
): DesignLinkRow | null {
  const row = db
    .prepare(`SELECT ${COLUMNS} FROM design_link WHERE design_id = ?`)
    .get(designId);
  return row === undefined ? null : toDesignLink(row);
}

// 残した日時の新しい順（同じなら番号の大きい順）に `limit` 件まで（DD-02 FN-066 手順 2）。
export function listDesignLinkRows(
  db: Database,
  limit: number,
): DesignLinkRow[] {
  return db
    .prepare(
      `SELECT ${COLUMNS} FROM design_link
        ORDER BY created_at DESC, design_id DESC LIMIT ?`,
    )
    .all(limit)
    .map(toDesignLink);
}

// 1行を消す。無ければ何もしない（DD-02 FN-066 手順 3）。
export function deleteDesignLinkRow(db: Database, designId: number): void {
  db.prepare("DELETE FROM design_link WHERE design_id = ?").run(designId);
}

// まだ解析していないリンクを古い順に `limit` 件まで（DD-02 FN-067 手順 2）。
export function listPendingDesignLinkRows(
  db: Database,
  limit: number,
): DesignLinkRow[] {
  return db
    .prepare(
      `SELECT ${COLUMNS} FROM design_link
        WHERE analyzed_at IS NULL ORDER BY design_id LIMIT ?`,
    )
    .all(limit)
    .map(toDesignLink);
}

// 解析済みの印を、まだ空の行にだけ入れる（DD-02 FN-067 手順 3）。入れた件数を返す。
export function markDesignLinkAnalyzed(
  db: Database,
  values: {
    designId: number;
    analyzedAt: string;
    detectedKind: DesignLinkKindValue | null;
    resultNote: string | null;
  },
): number {
  return Number(
    db
      .prepare(
        `UPDATE design_link SET analyzed_at = ?, detected_kind = ?, result_note = ?
          WHERE design_id = ? AND analyzed_at IS NULL`,
      )
      .run(
        values.analyzedAt,
        values.detectedKind,
        values.resultNote,
        values.designId,
      ).changes,
  );
}
