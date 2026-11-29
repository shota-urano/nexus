import type { Database } from "../db/connection";

// ENT-016 本質のセットと ENT-017 本質の答え（DD-03 `essence_set`、`essence_answer`）の読み書き
// （DD-01 M22。DD-02 FN-007、FN-013、FN-029〜FN-033。CR-026）。

export const ESSENCE_KIND_VALUE = "essence";

// セットを残すときの値（`essence_set` のうち画像の列を除く全ての列）。
export interface EssenceSetValues {
  unitTitle: string;
  lessonBodyMd: string;
  closingMd: string | null;
  problemsJson: string;
  rawPayloadJson: string;
}

// 日付の本質の内容ID（`content_essence_date_uq` で1つまで）。無ければ null。
export function findEssenceContentIdByDate(
  db: Database,
  targetDate: string,
): number | null {
  const row = db
    .prepare(
      "SELECT content_id FROM content WHERE kind = 'essence' AND target_date = ?",
    )
    .get(targetDate);
  return row === undefined ? null : Number(row.content_id);
}

// セットを作る（内容を作った後に呼ぶ）。
export function insertEssenceSetRow(
  db: Database,
  contentId: number,
  values: EssenceSetValues,
): void {
  db.prepare(
    `INSERT INTO essence_set
       (content_id, unit_title, lesson_body_md, closing_md, problems_json, raw_payload_json)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    contentId,
    values.unitTitle,
    values.lessonBodyMd,
    values.closingMd,
    values.problemsJson,
    values.rawPayloadJson,
  );
}

// セットの画像の列のほかを新しい値にする（BD-02 FN-007。画像と答えと採点は残す。FN-030）。
export function updateEssenceSetRow(
  db: Database,
  contentId: number,
  values: EssenceSetValues,
): void {
  db.prepare(
    `UPDATE essence_set SET unit_title = ?, lesson_body_md = ?, closing_md = ?,
       problems_json = ?, raw_payload_json = ?
     WHERE content_id = ?`,
  ).run(
    values.unitTitle,
    values.lessonBodyMd,
    values.closingMd,
    values.problemsJson,
    values.rawPayloadJson,
    contentId,
  );
}

// 4コマの画像を置き換える（BD-02 FN-030）。
export function updateEssenceImage(
  db: Database,
  contentId: number,
  mediaType: string,
  data: Uint8Array,
  receivedAt: string,
): void {
  db.prepare(
    `UPDATE essence_set SET image_media_type = ?, image_data = ?, image_received_at = ?
     WHERE content_id = ?`,
  ).run(mediaType, data, receivedAt, contentId);
}

// 4コマの画像。無ければ null。
export function findEssenceImage(
  db: Database,
  contentId: number,
): { mediaType: string; data: Uint8Array } | null {
  const row = db
    .prepare(
      `SELECT s.image_media_type, s.image_data
         FROM content AS c JOIN essence_set AS s ON s.content_id = c.content_id
        WHERE c.kind = 'essence' AND c.content_id = ? AND s.image_data IS NOT NULL`,
    )
    .get(contentId);
  if (row === undefined) return null;
  return {
    mediaType: String(row.image_media_type),
    data: row.image_data as Uint8Array,
  };
}

// sharpen に返すセット（DD-02 FN-013）。届いた原文と、内容を受け取った日時。
export function findEssenceSetForSenderByDate(
  db: Database,
  targetDate: string,
): { rawPayloadJson: string; receivedAt: string } | null {
  const row = db
    .prepare(
      `SELECT s.raw_payload_json, c.received_at
         FROM content AS c JOIN essence_set AS s ON s.content_id = c.content_id
        WHERE c.kind = 'essence' AND c.target_date = ?`,
    )
    .get(targetDate);
  if (row === undefined) return null;
  return {
    rawPayloadJson: String(row.raw_payload_json),
    receivedAt: String(row.received_at),
  };
}

// 本質の答えの行（返った採点を含む）。
export interface EssenceAnswerRow {
  answersJson: string;
  completedAt: string;
  gradingJson: string | null;
  gradedAt: string | null;
}

function toAnswerRow(row: Record<string, unknown>): EssenceAnswerRow | null {
  if (row.answers_json === null || row.answers_json === undefined) return null;
  return {
    answersJson: String(row.answers_json),
    completedAt: String(row.completed_at),
    gradingJson: (row.grading_json as string | null) ?? null,
    gradedAt: (row.graded_at as string | null) ?? null,
  };
}

// 日付の本質のセットの内容ID と問題と答え。セットが無ければ null。答えが無ければ answer が null。
export interface EssenceByDateRow {
  contentId: number;
  problemsJson: string;
  answer: EssenceAnswerRow | null;
}

export function findEssenceByDate(
  db: Database,
  targetDate: string,
): EssenceByDateRow | null {
  const row = db
    .prepare(
      `SELECT c.content_id, s.problems_json, a.answers_json, a.completed_at, a.grading_json, a.graded_at
         FROM content AS c
         JOIN essence_set AS s ON s.content_id = c.content_id
         LEFT JOIN essence_answer AS a ON a.content_id = s.content_id
        WHERE c.kind = 'essence' AND c.target_date = ?`,
    )
    .get(targetDate);
  if (row === undefined) return null;
  return {
    contentId: Number(row.content_id),
    problemsJson: String(row.problems_json),
    answer: toAnswerRow(row),
  };
}

// 返った採点を置き換える（BD-02 FN-029）。答えがあるときだけ変わる。
export function updateEssenceGrading(
  db: Database,
  contentId: number,
  gradingJson: string,
  gradedAt: string,
): void {
  db.prepare(
    "UPDATE essence_answer SET grading_json = ?, graded_at = ? WHERE content_id = ?",
  ).run(gradingJson, gradedAt, contentId);
}

// 一覧の1行（DD-02 FN-031）。
export interface EssenceSetListRow {
  contentId: number;
  unitTitle: string;
  targetDate: string;
  receivedAt: string;
  openedAt: string | null;
  isRead: boolean;
  isSaved: boolean;
  isCompleted: boolean;
  isGraded: boolean;
}

// 一覧（FN-031）。対象日と ID の大きい順に `count` 件まで読む（DD-02 3章 P03 手順 2）。
export function listEssenceSetRows(
  db: Database,
  after: { value: string; id: number } | null,
  count: number,
): EssenceSetListRow[] {
  const afterCondition =
    after === null
      ? ""
      : "AND (c.target_date < ? OR (c.target_date = ? AND c.content_id < ?))";
  const params =
    after === null ? [count] : [after.value, after.value, after.id, count];
  return db
    .prepare(
      `SELECT c.content_id AS content_id,
              e.unit_title AS unit_title,
              c.target_date AS target_date,
              c.received_at AS received_at,
              s.opened_at AS opened_at,
              COALESCE(s.is_read, 0) AS is_read,
              COALESCE(s.is_saved, 0) AS is_saved,
              a.content_id IS NOT NULL AS is_completed,
              a.graded_at IS NOT NULL AS is_graded
         FROM content AS c
         JOIN essence_set AS e ON e.content_id = c.content_id
         LEFT JOIN essence_answer AS a ON a.content_id = c.content_id
         LEFT JOIN content_state AS s ON s.content_id = c.content_id
        WHERE c.kind = 'essence'
          ${afterCondition}
        ORDER BY c.target_date DESC, c.content_id DESC
        LIMIT ?`,
    )
    .all(...params)
    .map((row) => ({
      contentId: Number(row.content_id),
      unitTitle: String(row.unit_title),
      targetDate: String(row.target_date),
      receivedAt: String(row.received_at),
      openedAt: (row.opened_at as string | null) ?? null,
      isRead: Number(row.is_read) === 1,
      isSaved: Number(row.is_saved) === 1,
      isCompleted: Number(row.is_completed) === 1,
      isGraded: Number(row.is_graded) === 1,
    }));
}

// 教材の1行（DD-02 FN-032）。
export interface EssenceSetDetailRow {
  contentId: number;
  unitTitle: string;
  targetDate: string;
  lessonBodyMd: string;
  closingMd: string | null;
  problemsJson: string;
  hasImage: boolean;
  answer: EssenceAnswerRow | null;
}

export function findEssenceSetDetail(
  db: Database,
  contentId: number,
): EssenceSetDetailRow | null {
  const row = db
    .prepare(
      `SELECT c.content_id, e.unit_title, c.target_date, e.lesson_body_md, e.closing_md,
              e.problems_json, e.image_data IS NOT NULL AS has_image,
              a.answers_json, a.completed_at, a.grading_json, a.graded_at
         FROM content AS c
         JOIN essence_set AS e ON e.content_id = c.content_id
         LEFT JOIN essence_answer AS a ON a.content_id = c.content_id
        WHERE c.kind = 'essence' AND c.content_id = ?`,
    )
    .get(contentId);
  if (row === undefined) return null;
  return {
    contentId: Number(row.content_id),
    unitTitle: String(row.unit_title),
    targetDate: String(row.target_date),
    lessonBodyMd: String(row.lesson_body_md),
    closingMd: (row.closing_md as string | null) ?? null,
    problemsJson: String(row.problems_json),
    hasImage: Number(row.has_image) === 1,
    answer: toAnswerRow(row),
  };
}

// 内容ID の本質のセットの問題（`problems_json`）。内容が無いか本質でなければ null。
export function findEssenceProblemsJson(
  db: Database,
  contentId: number,
): string | null {
  const row = db
    .prepare(
      `SELECT e.problems_json
         FROM content AS c JOIN essence_set AS e ON e.content_id = c.content_id
        WHERE c.kind = 'essence' AND c.content_id = ?`,
    )
    .get(contentId);
  return row === undefined ? null : String(row.problems_json);
}

// 答えを置き換える（無ければ作る。BD-02 FN-033）。返った採点は残す（RD-03 R29）。
export function upsertEssenceAnswerRow(
  db: Database,
  contentId: number,
  answersJson: string,
  completedAt: string,
): void {
  db.prepare(
    `INSERT INTO essence_answer (content_id, answers_json, completed_at) VALUES (?, ?, ?)
     ON CONFLICT (content_id) DO UPDATE
        SET answers_json = excluded.answers_json, completed_at = excluded.completed_at`,
  ).run(contentId, answersJson, completedAt);
}

// AI チャットに渡す本質のセット（DD-02 3章 P07 手順 3 の本質）。
export function findChatEssenceSet(
  db: Database,
  contentId: number,
): { unitTitle: string; lessonBodyMd: string; problemsJson: string } | null {
  const row = db
    .prepare(
      "SELECT unit_title, lesson_body_md, problems_json FROM essence_set WHERE content_id = ?",
    )
    .get(contentId);
  if (row === undefined) return null;
  return {
    unitTitle: String(row.unit_title),
    lessonBodyMd: String(row.lesson_body_md),
    problemsJson: String(row.problems_json),
  };
}

// ホームの本質の続き（DD-02 FN-020）。対象日が一番新しい本質の教材。無ければ null。
export function findLatestEssenceForHome(db: Database): {
  contentId: number;
  unitTitle: string;
  isCompleted: boolean;
  isGraded: boolean;
} | null {
  const row = db
    .prepare(
      `SELECT c.content_id, e.unit_title,
              a.content_id IS NOT NULL AS is_completed,
              a.graded_at IS NOT NULL AS is_graded
         FROM content AS c
         JOIN essence_set AS e ON e.content_id = c.content_id
         LEFT JOIN essence_answer AS a ON a.content_id = c.content_id
        WHERE c.kind = 'essence'
        ORDER BY c.target_date DESC, c.content_id DESC
        LIMIT 1`,
    )
    .get();
  if (row === undefined) return null;
  return {
    contentId: Number(row.content_id),
    unitTitle: String(row.unit_title),
    isCompleted: Number(row.is_completed) === 1,
    isGraded: Number(row.is_graded) === 1,
  };
}

// 対象日の種類の内容があるか（ホームの未着。BD-02 FN-020。CR-026）。
export function hasContentOn(
  db: Database,
  kind: string,
  targetDate: string,
): boolean {
  return (
    db
      .prepare("SELECT 1 FROM content WHERE kind = ? AND target_date = ?")
      .get(kind, targetDate) !== undefined
  );
}
