import type { Database } from "../db/connection";
import type { DesignLinkKindValue } from "./design-link";

// ENT-033 デザインの解析結果（DD-03 `design_entry`）の読み書き（DD-01 M22。DD-02 FN-068、FN-069。CR-044）。

export type DesignEntrySourceValue = "nexus" | "vogue";

export interface DesignEntryTasteValue {
  key: string;
  name: string;
}

export interface DesignEntryPartValue {
  name: string;
  note?: string;
}

// 一覧で読む行（スクリーンショットの中身は読まない）。
export interface DesignEntrySummaryRow {
  entryId: number;
  source: DesignEntrySourceValue;
  designId: number | null;
  url: string;
  title: string;
  kind: DesignLinkKindValue;
  tastes: DesignEntryTasteValue[];
  hasScreenshot: boolean;
  receivedAt: string;
  updatedAt: string;
}

export interface DesignEntryDetailRow extends DesignEntrySummaryRow {
  summary: string;
  parts: DesignEntryPartValue[];
  // 本人のリンクの一言のメモ（`source` が nexus のとき）。vogue の分は null。
  note: string | null;
}

export interface DesignEntryValues {
  entryKey: string;
  source: DesignEntrySourceValue;
  designId: number | null;
  url: string;
  title: string;
  kind: DesignLinkKindValue;
  tastes: DesignEntryTasteValue[];
  summary: string;
  parts: DesignEntryPartValue[];
  screenshot: { type: string; data: Uint8Array } | null;
}

const SUMMARY_COLUMNS = `e.entry_id, e.source, e.design_id, e.url, e.title, e.kind, e.tastes_json,
  e.screenshot_type IS NOT NULL AS has_screenshot, e.received_at, e.updated_at`;

function toSummary(row: Record<string, unknown>): DesignEntrySummaryRow {
  return {
    entryId: Number(row.entry_id),
    source: row.source as DesignEntrySourceValue,
    designId:
      row.design_id === null || row.design_id === undefined
        ? null
        : Number(row.design_id),
    url: String(row.url),
    title: String(row.title),
    kind: row.kind as DesignLinkKindValue,
    tastes: JSON.parse(String(row.tastes_json)) as DesignEntryTasteValue[],
    hasScreenshot: Number(row.has_screenshot) === 1,
    receivedAt: String(row.received_at),
    updatedAt: String(row.updated_at),
  };
}

export function findDesignEntryIdByKey(
  db: Database,
  entryKey: string,
): number | null {
  const row = db
    .prepare("SELECT entry_id FROM design_entry WHERE entry_key = ?")
    .get(entryKey);
  return row === undefined ? null : Number(row.entry_id);
}

export function insertDesignEntryRow(
  db: Database,
  values: DesignEntryValues,
  now: string,
): number {
  return Number(
    db
      .prepare(
        `INSERT INTO design_entry (entry_key, source, design_id, url, title, kind, tastes_json,
           summary, parts_json, received_at, updated_at, screenshot_type, screenshot)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        values.entryKey,
        values.source,
        values.designId,
        values.url,
        values.title,
        values.kind,
        JSON.stringify(values.tastes),
        values.summary,
        JSON.stringify(values.parts),
        now,
        now,
        values.screenshot?.type ?? null,
        values.screenshot?.data ?? null,
      ).lastInsertRowid,
  );
}

// 件の名前の行を置き換える（`received_at` は変えない）。出どころとリンクは件の名前で決まるので変わらない。
export function replaceDesignEntryRow(
  db: Database,
  entryId: number,
  values: DesignEntryValues,
  now: string,
): void {
  db.prepare(
    `UPDATE design_entry SET url = ?, title = ?, kind = ?, tastes_json = ?, summary = ?,
       parts_json = ?, updated_at = ?, screenshot_type = ?, screenshot = ?
      WHERE entry_id = ?`,
  ).run(
    values.url,
    values.title,
    values.kind,
    JSON.stringify(values.tastes),
    values.summary,
    JSON.stringify(values.parts),
    now,
    values.screenshot?.type ?? null,
    values.screenshot?.data ?? null,
    entryId,
  );
}

// 受けた日時の新しい順（同じなら番号の大きい順）に `limit` 件まで（DD-02 FN-069 手順 2）。
export function listDesignEntryRows(
  db: Database,
  limit: number,
): DesignEntrySummaryRow[] {
  return db
    .prepare(
      `SELECT ${SUMMARY_COLUMNS} FROM design_entry e
        ORDER BY e.received_at DESC, e.entry_id DESC LIMIT ?`,
    )
    .all(limit)
    .map(toSummary);
}

export function findDesignEntryRow(
  db: Database,
  entryId: number,
): DesignEntryDetailRow | null {
  const row = db
    .prepare(
      `SELECT ${SUMMARY_COLUMNS}, e.summary, e.parts_json, l.note
         FROM design_entry e LEFT JOIN design_link l ON l.design_id = e.design_id
        WHERE e.entry_id = ?`,
    )
    .get(entryId);
  if (row === undefined) return null;
  return {
    ...toSummary(row),
    summary: String(row.summary),
    parts: JSON.parse(String(row.parts_json)) as DesignEntryPartValue[],
    note:
      row.source === "nexus" && row.note !== null && row.note !== undefined
        ? String(row.note)
        : null,
  };
}

export function findDesignEntryScreenshot(
  db: Database,
  entryId: number,
): { type: string; data: Uint8Array } | null {
  const row = db
    .prepare(
      `SELECT screenshot_type, screenshot FROM design_entry
        WHERE entry_id = ? AND screenshot IS NOT NULL`,
    )
    .get(entryId);
  if (row === undefined) return null;
  return {
    type: String(row.screenshot_type),
    data: row.screenshot as Uint8Array,
  };
}
