import type { Database } from "../db/connection";

// ENT-030 お題（DD-03 `thinking_topic`）と ENT-031 思考トレの記録（`thinking_record`）の読み書き
// （DD-01 M22。DD-02 FN-060〜FN-064、FN-020。CR-038）。段は空の列を条件にした更新で進める。
// 壁打ちの発言（`thinking_turn`）と時計の中断（`thinking_pause`）は CR-046。

export interface ThinkingTopicRow {
  date: string;
  kind: string;
  theme: string;
  topicMd: string;
  answerFormatMd: string;
  evidenceMd: string | null;
  adversaryRoleMd: string | null;
  judgeRoleMd: string | null;
  sparringRoleMd: string | null;
  essenceMd: string | null;
  previousScoreMd: string | null;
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
  weaknessDraftDoneAt: string | null;
  weakness: string | null;
  completedAt: string | null;
  lastActivityAt: string | null;
}

export interface ThinkingTurnRow {
  seq: number;
  speaker: "self" | "ai";
  body: string;
  createdAt: string;
  doneAt: string | null;
}

export interface ThinkingPauseRow {
  seq: number;
  reason: "manual" | "idle";
  pausedAt: string;
  resumedAt: string | null;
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
    adversaryRoleMd: s(row.adversary_role_md),
    judgeRoleMd: s(row.judge_role_md),
    sparringRoleMd: s(row.sparring_role_md),
    essenceMd: s(row.essence_md),
    previousScoreMd: s(row.previous_score_md),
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
    weaknessDraftDoneAt: s(row.weakness_draft_done_at),
    weakness: s(row.weakness),
    completedAt: s(row.completed_at),
    lastActivityAt: s(row.last_activity_at),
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
        adversary_role_md, judge_role_md, sparring_role_md, essence_md, previous_score_md,
        weakness_log_md, received_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (thinking_date) DO UPDATE SET
       kind = excluded.kind, theme = excluded.theme, topic_md = excluded.topic_md,
       answer_format_md = excluded.answer_format_md, evidence_md = excluded.evidence_md,
       adversary_role_md = excluded.adversary_role_md, judge_role_md = excluded.judge_role_md,
       sparring_role_md = excluded.sparring_role_md, essence_md = excluded.essence_md,
       previous_score_md = excluded.previous_score_md,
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
    topic.sparringRoleMd,
    topic.essenceMd,
    topic.previousScoreMd,
    topic.weaknessLogMd,
    topic.receivedAt,
  );
  return created;
}

// 記録が無ければ、初めて開いた日時を `at` にして作る（時計の最後の入力も `at`。CR-046）。
export function ensureThinkingRecord(
  db: Database,
  date: string,
  at: string,
): void {
  db.prepare(
    "INSERT INTO thinking_record (thinking_date, opened_at, last_activity_at) VALUES (?, ?, ?) ON CONFLICT (thinking_date) DO NOTHING",
  ).run(date, at, at);
}

export interface ThinkingListRow {
  date: string;
  kind: string;
  theme: string;
  // 壁打ちの回か（CR-046）
  mode: "sparring" | "classic";
  previousScoreMd: string | null;
  record: ThinkingRecordRow | null;
}

// お題と記録を日付の新しい順に全部（年に約260件）。
export function listThinkingRows(db: Database): ThinkingListRow[] {
  const topics = db
    .prepare(
      `SELECT thinking_date, kind, theme, sparring_role_md IS NOT NULL AS sparring, previous_score_md
         FROM thinking_topic ORDER BY thinking_date DESC`,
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
    mode: Number(row.sparring) === 1 ? "sparring" : "classic",
    previousScoreMd: s(row.previous_score_md),
    record: records.get(String(row.thinking_date)) ?? null,
  }));
}

// v1 か v2 を固定する。条件（段）に合わなければ 0 を返す。
// 今までの回の v2 は反論の後、壁打ちの回の v2 は v1 の後（CR-046）。
export function lockThinkingAnswer(
  db: Database,
  date: string,
  step: "v1" | "v2",
  text: string,
  confidence: number,
  at: string,
  sparring = false,
): number {
  const sql =
    step === "v1"
      ? `UPDATE thinking_record SET v1_text = ?, v1_confidence = ?, v1_locked_at = ?
          WHERE thinking_date = ? AND v1_locked_at IS NULL`
      : `UPDATE thinking_record SET v2_text = ?, v2_confidence = ?, v2_locked_at = ?
          WHERE thinking_date = ? AND ${
            sparring ? "v1_locked_at" : "adversary_done_at"
          } IS NOT NULL AND v2_locked_at IS NULL`;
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
// 今までの回は評価の後、壁打ちの回は v2 の後（CR-046）。
export function completeThinking(
  db: Database,
  date: string,
  weakness: string,
  at: string,
  sparring = false,
): number {
  return Number(
    db
      .prepare(
        `UPDATE thinking_record SET weakness = ?, completed_at = ?
          WHERE thinking_date = ? AND ${
            sparring ? "v2_locked_at" : "evaluation_done_at"
          } IS NOT NULL AND completed_at IS NULL`,
      )
      .run(weakness, at, date).changes,
  );
}

// ---- 壁打ちの回（CR-046） ----

// 弱点1行の案を残す（v2 の後、まだ案が無いときだけ）。
export function completeWeaknessDraft(
  db: Database,
  date: string,
  draft: string,
  at: string,
): number {
  return Number(
    db
      .prepare(
        `UPDATE thinking_record SET weakness_draft = ?, weakness_draft_done_at = ?
          WHERE thinking_date = ? AND v2_locked_at IS NOT NULL AND weakness_draft_done_at IS NULL`,
      )
      .run(draft, at, date).changes,
  );
}

export function setLastActivity(db: Database, date: string, at: string): void {
  db.prepare(
    "UPDATE thinking_record SET last_activity_at = ? WHERE thinking_date = ?",
  ).run(at, date);
}

function toTurn(row: Record<string, unknown>): ThinkingTurnRow {
  return {
    seq: Number(row.seq),
    speaker: String(row.speaker) as "self" | "ai",
    body: String(row.body),
    createdAt: String(row.created_at),
    doneAt: s(row.done_at),
  };
}

// 壁打ちの発言を古い順に全部。
export function listThinkingTurns(
  db: Database,
  date: string,
): ThinkingTurnRow[] {
  return db
    .prepare(
      "SELECT seq, speaker, body, created_at, done_at FROM thinking_turn WHERE thinking_date = ? ORDER BY seq",
    )
    .all(date)
    .map(toTurn);
}

// 発言を足す。本人の発言は書いた時刻を `done_at` にも入れる。AI の発言は空で作る。足した番号を返す。
export function insertThinkingTurn(
  db: Database,
  date: string,
  speaker: "self" | "ai",
  body: string,
  at: string,
): number {
  const row = db
    .prepare(
      "SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM thinking_turn WHERE thinking_date = ?",
    )
    .get(date);
  const seq = Number(row?.next ?? 1);
  db.prepare(
    "INSERT INTO thinking_turn (thinking_date, seq, speaker, body, created_at, done_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(date, seq, speaker, body, at, speaker === "self" ? at : null);
  return seq;
}

// できていない AI の発言（1つまで）。無ければ null。
export function findPendingAiTurn(
  db: Database,
  date: string,
): ThinkingTurnRow | null {
  const row = db
    .prepare(
      "SELECT seq, speaker, body, created_at, done_at FROM thinking_turn WHERE thinking_date = ? AND speaker = 'ai' AND done_at IS NULL ORDER BY seq DESC LIMIT 1",
    )
    .get(date);
  return row === undefined ? null : toTurn(row);
}

// できていない AI の発言の途中の文を置き換える。
export function setPendingAiTurnText(
  db: Database,
  date: string,
  seq: number,
  body: string,
): number {
  return Number(
    db
      .prepare(
        "UPDATE thinking_turn SET body = ? WHERE thinking_date = ? AND seq = ? AND speaker = 'ai' AND done_at IS NULL",
      )
      .run(body, date, seq).changes,
  );
}

// AI の発言をできたことにする。
export function completeAiTurn(
  db: Database,
  date: string,
  seq: number,
  body: string,
  at: string,
): number {
  return Number(
    db
      .prepare(
        "UPDATE thinking_turn SET body = ?, done_at = ? WHERE thinking_date = ? AND seq = ? AND speaker = 'ai' AND done_at IS NULL",
      )
      .run(body, at, date, seq).changes,
  );
}

// できていない AI の発言を消す（v2 を確定したら AI は発言しない）。
export function deletePendingAiTurns(db: Database, date: string): void {
  db.prepare(
    "DELETE FROM thinking_turn WHERE thinking_date = ? AND speaker = 'ai' AND done_at IS NULL",
  ).run(date);
}

export function listThinkingPauses(
  db: Database,
  date: string,
): ThinkingPauseRow[] {
  return db
    .prepare(
      "SELECT seq, reason, paused_at, resumed_at FROM thinking_pause WHERE thinking_date = ? ORDER BY seq",
    )
    .all(date)
    .map((row) => ({
      seq: Number(row.seq),
      reason: String(row.reason) as "manual" | "idle",
      pausedAt: String(row.paused_at),
      resumedAt: s(row.resumed_at),
    }));
}

// 中断を足す。`resumedAt` が null なら、再開していない中断。
export function insertThinkingPause(
  db: Database,
  date: string,
  reason: "manual" | "idle",
  pausedAt: string,
  resumedAt: string | null,
): void {
  const row = db
    .prepare(
      "SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM thinking_pause WHERE thinking_date = ?",
    )
    .get(date);
  db.prepare(
    "INSERT INTO thinking_pause (thinking_date, seq, reason, paused_at, resumed_at) VALUES (?, ?, ?, ?, ?)",
  ).run(date, Number(row?.next ?? 1), reason, pausedAt, resumedAt);
}

// 再開していない中断を閉じる。閉じた数を返す。
export function closeOpenThinkingPause(
  db: Database,
  date: string,
  at: string,
): number {
  return Number(
    db
      .prepare(
        "UPDATE thinking_pause SET resumed_at = ? WHERE thinking_date = ? AND resumed_at IS NULL",
      )
      .run(at, date).changes,
  );
}
