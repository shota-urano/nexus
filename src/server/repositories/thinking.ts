import type { Database } from "../db/connection";

// ENT-030 お題（DD-03 `thinking_topic`）と ENT-031 思考トレの記録（`thinking_record`）の読み書き
// （DD-01 M22。DD-02 FN-060〜FN-064、FN-020。CR-038）。段は空の列を条件にした更新で進める。

export interface ThinkingTopicRow {
  date: string;
  kind: string;
  theme: string;
  topicMd: string;
  answerFormatMd: string;
  evidenceMd: string | null;
  adversaryRoleMd: string;
  judgeRoleMd: string;
  weaknessLogMd: string | null;
  receivedAt: string;
}

export interface ThinkingRecordRow {
  date: string;
  openedAt: string;
  v1Text: string | null;
  v1Confidence: number | null;
  v1LockedAt: string | null;
  adversaryMd: string;
  adversaryDoneAt: string | null;
  v2Text: string | null;
  v2Confidence: number | null;
  v2LockedAt: string | null;
  evaluationMd: string;
  evaluationDoneAt: string | null;
  weaknessDraft: string;
  weakness: string | null;
  completedAt: string | null;
}

const s = (value: unknown): string | null =>
  value === null || value === undefined ? null : String(value);
const n = (value: unknown): number | null =>
  value === null || value === undefined ? null : Number(value);

function toTopic(row: Record<string, unknown>): ThinkingTopicRow {
  return {
    date: String(row.thinking_date),
    kind: String(row.kind),
    theme: String(row.theme),
    topicMd: String(row.topic_md),
    answerFormatMd: String(row.answer_format_md),
    evidenceMd: s(row.evidence_md),
    adversaryRoleMd: String(row.adversary_role_md),
    judgeRoleMd: String(row.judge_role_md),
    weaknessLogMd: s(row.weakness_log_md),
    receivedAt: String(row.received_at),
  };
}

function toRecord(row: Record<string, unknown>): ThinkingRecordRow {
  return {
    date: String(row.thinking_date),
    openedAt: String(row.opened_at),
    v1Text: s(row.v1_text),
    v1Confidence: n(row.v1_confidence),
    v1LockedAt: s(row.v1_locked_at),
    adversaryMd: String(row.adversary_md),
    adversaryDoneAt: s(row.adversary_done_at),
    v2Text: s(row.v2_text),
    v2Confidence: n(row.v2_confidence),
    v2LockedAt: s(row.v2_locked_at),
    evaluationMd: String(row.evaluation_md),
    evaluationDoneAt: s(row.evaluation_done_at),
    weaknessDraft: String(row.weakness_draft),
    weakness: s(row.weakness),
    completedAt: s(row.completed_at),
  };
}

export function findThinkingTopic(
  db: Database,
  date: string,
): ThinkingTopicRow | null {
  const row = db
    .prepare("SELECT * FROM thinking_topic WHERE thinking_date = ?")
    .get(date);
  return row === undefined ? null : toTopic(row);
}

export function findThinkingRecord(
  db: Database,
  date: string,
): ThinkingRecordRow | null {
  const row = db
    .prepare("SELECT * FROM thinking_record WHERE thinking_date = ?")
    .get(date);
  return row === undefined ? null : toRecord(row);
}

// お題を作るか置き換える。作ったら真を返す。
export function upsertThinkingTopic(
  db: Database,
  topic: ThinkingTopicRow,
): boolean {
  const created = findThinkingTopic(db, topic.date) === null;
  db.prepare(
    `INSERT INTO thinking_topic
       (thinking_date, kind, theme, topic_md, answer_format_md, evidence_md,
        adversary_role_md, judge_role_md, weakness_log_md, received_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (thinking_date) DO UPDATE SET
       kind = excluded.kind, theme = excluded.theme, topic_md = excluded.topic_md,
       answer_format_md = excluded.answer_format_md, evidence_md = excluded.evidence_md,
       adversary_role_md = excluded.adversary_role_md, judge_role_md = excluded.judge_role_md,
       weakness_log_md = excluded.weakness_log_md, received_at = excluded.received_at`,
  ).run(
    topic.date,
    topic.kind,
    topic.theme,
    topic.topicMd,
    topic.answerFormatMd,
    topic.evidenceMd,
    topic.adversaryRoleMd,
    topic.judgeRoleMd,
    topic.weaknessLogMd,
    topic.receivedAt,
  );
  return created;
}

// 記録が無ければ、初めて開いた日時を `at` にして作る。
export function ensureThinkingRecord(
  db: Database,
  date: string,
  at: string,
): void {
  db.prepare(
    "INSERT INTO thinking_record (thinking_date, opened_at) VALUES (?, ?) ON CONFLICT (thinking_date) DO NOTHING",
  ).run(date, at);
}

export interface ThinkingListRow {
  date: string;
  kind: string;
  theme: string;
  record: ThinkingRecordRow | null;
}

// お題と記録を日付の新しい順に全部（年に約260件）。
export function listThinkingRows(db: Database): ThinkingListRow[] {
  const topics = db
    .prepare(
      "SELECT thinking_date, kind, theme FROM thinking_topic ORDER BY thinking_date DESC",
    )
    .all();
  const records = new Map(
    db
      .prepare("SELECT * FROM thinking_record")
      .all()
      .map((row) => [String(row.thinking_date), toRecord(row)] as const),
  );
  return topics.map((row) => ({
    date: String(row.thinking_date),
    kind: String(row.kind),
    theme: String(row.theme),
    record: records.get(String(row.thinking_date)) ?? null,
  }));
}

// v1 か v2 を固定する。条件（段）に合わなければ 0 を返す。
export function lockThinkingAnswer(
  db: Database,
  date: string,
  step: "v1" | "v2",
  text: string,
  confidence: number,
  at: string,
): number {
  const sql =
    step === "v1"
      ? `UPDATE thinking_record SET v1_text = ?, v1_confidence = ?, v1_locked_at = ?
          WHERE thinking_date = ? AND v1_locked_at IS NULL`
      : `UPDATE thinking_record SET v2_text = ?, v2_confidence = ?, v2_locked_at = ?
          WHERE thinking_date = ? AND adversary_done_at IS NOT NULL AND v2_locked_at IS NULL`;
  return Number(db.prepare(sql).run(text, confidence, at, date).changes);
}

// 反論か評価の途中の文を置き換える（完了の前だけ）。
export function setThinkingAiText(
  db: Database,
  date: string,
  step: "adversary" | "judge",
  text: string,
): number {
  const sql =
    step === "adversary"
      ? "UPDATE thinking_record SET adversary_md = ? WHERE thinking_date = ? AND adversary_done_at IS NULL"
      : "UPDATE thinking_record SET evaluation_md = ? WHERE thinking_date = ? AND evaluation_done_at IS NULL";
  return Number(db.prepare(sql).run(text, date).changes);
}

// 反論か評価を完了にする。評価のときは弱点1行の下書きも入れる。
export function completeThinkingAi(
  db: Database,
  date: string,
  step: "adversary" | "judge",
  text: string,
  at: string,
  weaknessDraft: string,
): number {
  const sql =
    step === "adversary"
      ? `UPDATE thinking_record SET adversary_md = ?, adversary_done_at = ?
          WHERE thinking_date = ? AND v1_locked_at IS NOT NULL AND adversary_done_at IS NULL`
      : `UPDATE thinking_record SET evaluation_md = ?, evaluation_done_at = ?, weakness_draft = ?
          WHERE thinking_date = ? AND v2_locked_at IS NOT NULL AND evaluation_done_at IS NULL`;
  const params =
    step === "adversary" ? [text, at, date] : [text, at, weaknessDraft, date];
  return Number(db.prepare(sql).run(...params).changes);
}

// 弱点1行を確定して完了にする。条件に合わなければ 0 を返す。
export function completeThinking(
  db: Database,
  date: string,
  weakness: string,
  at: string,
): number {
  return Number(
    db
      .prepare(
        `UPDATE thinking_record SET weakness = ?, completed_at = ?
          WHERE thinking_date = ? AND evaluation_done_at IS NOT NULL AND completed_at IS NULL`,
      )
      .run(weakness, at, date).changes,
  );
}
