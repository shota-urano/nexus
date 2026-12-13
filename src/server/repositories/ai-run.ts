import type { Database } from "../db/connection";

// ENT-009 AI の実行（DD-03 `ai_run`）の読み書き（DD-01 M22）。
// 状態の遷移は全て、遷移の前の状態を条件にした更新で行う（DD-02 2章 状態の実装、DD-05 3章）。

// adversary（反論）と judge（評価）は思考トレ（CR-038）。sparring（壁打ちの発言）と weakness（弱点1行の案）は CR-046。
export type AiRunPurpose =
  "answer" | "relate" | "summarize" | ThinkingRunPurpose;
export type ThinkingRunPurpose =
  "adversary" | "judge" | "sparring" | "weakness";
export type AiRunState = "queued" | "running" | "done" | "failed" | "cancelled";

export interface AiRunRow {
  aiRunId: number;
  purpose: AiRunPurpose;
  state: AiRunState;
  replyMessageId: number | null;
  summaryConversationId: number | null;
  relateDeliveryId: number | null;
  // 思考トレの日付（目的が adversary か judge のとき。CR-038）。
  thinkingDate: string | null;
  attempt: number;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  failureReason: string | null;
}

const COLUMNS =
  "ai_run_id, purpose, state, reply_message_id, summary_conversation_id, relate_delivery_id, thinking_date, attempt, created_at, started_at, finished_at, failure_reason";

function toRow(row: Record<string, unknown>): AiRunRow {
  const nullableNumber = (value: unknown) =>
    value === null || value === undefined ? null : Number(value);
  const nullableString = (value: unknown) =>
    value === null || value === undefined ? null : String(value);
  return {
    aiRunId: Number(row.ai_run_id),
    purpose: String(row.purpose) as AiRunPurpose,
    state: String(row.state) as AiRunState,
    replyMessageId: nullableNumber(row.reply_message_id),
    summaryConversationId: nullableNumber(row.summary_conversation_id),
    relateDeliveryId: nullableNumber(row.relate_delivery_id),
    thinkingDate: nullableString(row.thinking_date),
    attempt: Number(row.attempt),
    createdAt: String(row.created_at),
    startedAt: nullableString(row.started_at),
    finishedAt: nullableString(row.finished_at),
    failureReason: nullableString(row.failure_reason),
  };
}

// 記事の関係の判定の実行を待ちに入れる。作った実行ID を返す。
export function insertQueuedRelateRun(
  db: Database,
  relateDeliveryId: number,
  attempt: number,
  createdAt: string,
): number {
  const result = db
    .prepare(
      "INSERT INTO ai_run (purpose, state, relate_delivery_id, attempt, created_at) VALUES ('relate', 'queued', ?, ?, ?)",
    )
    .run(relateDeliveryId, attempt, createdAt);
  return Number(result.lastInsertRowid);
}

// 次の待ちの実行を1つ選び、`state` が queued のときだけ running にする（DD-02 3章 P06 手順 2）。
// 選ぶ順: 目的の順（answer と思考トレの adversary・judge・sparring・weakness（本人が待っている。CR-038、CR-046）、relate、summarize）、同じ目的なら `created_at` の古い順。
// answer は、同じ会話の answer が running でないものだけを選ぶ。
// 拾えなければ null。書き込みの権利を持つトランザクションの中で呼ぶ（M20）。
export function claimNextQueuedRun(
  db: Database,
  startedAt: string,
): AiRunRow | null {
  const row = db
    .prepare(
      `UPDATE ai_run SET state = 'running', started_at = ?
       WHERE state = 'queued' AND ai_run_id = (
         SELECT r.ai_run_id FROM ai_run AS r
         LEFT JOIN message AS m ON m.message_id = r.reply_message_id
         WHERE r.state = 'queued'
           AND (
             r.purpose <> 'answer'
             OR NOT EXISTS (
               SELECT 1 FROM ai_run AS x
               JOIN message AS xm ON xm.message_id = x.reply_message_id
               WHERE x.purpose = 'answer'
                 AND x.state = 'running'
                 AND xm.conversation_id = m.conversation_id
             )
           )
         ORDER BY
           CASE r.purpose
             WHEN 'answer' THEN 0 WHEN 'adversary' THEN 0 WHEN 'judge' THEN 0
             WHEN 'sparring' THEN 0 WHEN 'weakness' THEN 0
             WHEN 'relate' THEN 1 ELSE 2
           END,
           r.created_at,
           r.ai_run_id
         LIMIT 1
       )
       RETURNING ${COLUMNS}`,
    )
    .get(startedAt);
  return row === undefined ? null : toRow(row);
}

// running のときだけ done にする。変えた行の数を返す（DD-02 3章 P06 手順 4）。
export function markRunDone(
  db: Database,
  aiRunId: number,
  finishedAt: string,
): number {
  return Number(
    db
      .prepare(
        "UPDATE ai_run SET state = 'done', finished_at = ? WHERE ai_run_id = ? AND state = 'running'",
      )
      .run(finishedAt, aiRunId).changes,
  );
}

// running のときだけ failed にする。変えた行の数を返す（DD-02 3章 P06 手順 5）。
export function markRunFailed(
  db: Database,
  aiRunId: number,
  failureReason: string,
  finishedAt: string,
): number {
  return Number(
    db
      .prepare(
        "UPDATE ai_run SET state = 'failed', failure_reason = ?, finished_at = ? WHERE ai_run_id = ? AND state = 'running'",
      )
      .run(failureReason, finishedAt, aiRunId).changes,
  );
}

// `state` が running の行を全て、`ai_run_id` の順に読む（AI Runner の起動のとき。DD-02 3章 P06 手順 1）。
export function listRunningRuns(db: Database): AiRunRow[] {
  return db
    .prepare(
      `SELECT ${COLUMNS} FROM ai_run WHERE state = 'running' ORDER BY ai_run_id`,
    )
    .all()
    .map(toRow);
}

export function findAiRun(db: Database, aiRunId: number): AiRunRow | null {
  const row = db
    .prepare(`SELECT ${COLUMNS} FROM ai_run WHERE ai_run_id = ?`)
    .get(aiRunId);
  return row === undefined ? null : toRow(row);
}

export interface QueueCounts {
  queuedCount: number;
  runningCount: number;
  // 一番古い待ちの `created_at`。待ちが無ければ null。
  oldestQueuedAt: string | null;
}

// 待ちの数、処理中の数、一番古い待ちの日時（状態を返す API。DD-04 `getHealth`）。
export function countQueue(db: Database): QueueCounts {
  const row = db
    .prepare(
      `SELECT
         COALESCE(SUM(state = 'queued'), 0) AS queued_count,
         COALESCE(SUM(state = 'running'), 0) AS running_count,
         MIN(CASE WHEN state = 'queued' THEN created_at END) AS oldest_queued_at
       FROM ai_run`,
    )
    .get();
  return {
    queuedCount: Number(row?.queued_count ?? 0),
    runningCount: Number(row?.running_count ?? 0),
    oldestQueuedAt:
      row?.oldest_queued_at === null || row?.oldest_queued_at === undefined
        ? null
        : String(row.oldest_queued_at),
  };
}

// 作った日時が境より前の実行を消す。消した行の数を返す（DD-02 FN-022 手順 3.1。BAT-002）。
// 日時は全て日本時間の同じ形の文字なので、文字の大小で比べる（DD-03 1章）。
export function deleteAiRunsCreatedBefore(
  db: Database,
  before: string,
): number {
  return Number(
    db.prepare("DELETE FROM ai_run WHERE created_at < ?").run(before).changes,
  );
}

// 質問の応答の実行を待ちに入れる。作った実行ID を返す。
export function insertQueuedAnswerRun(
  db: Database,
  replyMessageId: number,
  attempt: number,
  createdAt: string,
): number {
  const result = db
    .prepare(
      "INSERT INTO ai_run (purpose, state, reply_message_id, attempt, created_at) VALUES ('answer', 'queued', ?, ?, ?)",
    )
    .run(replyMessageId, attempt, createdAt);
  return Number(result.lastInsertRowid);
}

// ツールを使った回数（ENT-009）。
export interface ToolCounts {
  webSearch: number;
  webFetch: number;
  folderRead: number;
}

// ツールを使った回数を足す（DD-04 4.2）。
export function addToolCounts(
  db: Database,
  aiRunId: number,
  counts: ToolCounts,
): void {
  db.prepare(
    `UPDATE ai_run SET web_search_count = web_search_count + ?,
       web_fetch_count = web_fetch_count + ?,
       folder_read_count = folder_read_count + ?
     WHERE ai_run_id = ?`,
  ).run(counts.webSearch, counts.webFetch, counts.folderRead, aiRunId);
}

// 会話の要約の実行を待ちに入れる。作った実行ID を返す。
export function insertQueuedSummarizeRun(
  db: Database,
  conversationId: number,
  attempt: number,
  createdAt: string,
): number {
  const result = db
    .prepare(
      "INSERT INTO ai_run (purpose, state, summary_conversation_id, attempt, created_at) VALUES ('summarize', 'queued', ?, ?, ?)",
    )
    .run(conversationId, attempt, createdAt);
  return Number(result.lastInsertRowid);
}

// 同じ会話の summarize の実行が、待ちか処理中にあるか（DD-02 FN-015 会話の要約の手順 1。DD-05 3章）。
export function hasActiveSummarizeRun(
  db: Database,
  conversationId: number,
): boolean {
  return (
    db
      .prepare(
        "SELECT 1 FROM ai_run WHERE purpose = 'summarize' AND summary_conversation_id = ? AND state IN ('queued', 'running') LIMIT 1",
      )
      .get(conversationId) !== undefined
  );
}

// ---- 応答の送り直しと中止（DD-02 FN-016、3章 P06 手順 3）----

// AI の発言の一番新しい実行（`ai_run_id` の一番大きいもの）。無ければ null。
export function findLatestAnswerRun(
  db: Database,
  replyMessageId: number,
): AiRunRow | null {
  const row = db
    .prepare(
      `SELECT ${COLUMNS} FROM ai_run WHERE reply_message_id = ? ORDER BY ai_run_id DESC LIMIT 1`,
    )
    .get(replyMessageId);
  return row === undefined ? null : toRow(row);
}

// queued のときだけ cancelled にする。変えた行の数を返す（DD-02 FN-016 手順 3）。
export function markQueuedRunCancelled(
  db: Database,
  aiRunId: number,
  finishedAt: string,
): number {
  return Number(
    db
      .prepare(
        "UPDATE ai_run SET state = 'cancelled', finished_at = ? WHERE ai_run_id = ? AND state = 'queued'",
      )
      .run(finishedAt, aiRunId).changes,
  );
}

// running のときだけ cancelled にする。変えた行の数を返す（DD-02 3章 P06 手順 3。止める求めで止めたとき）。
export function markRunningRunCancelled(
  db: Database,
  aiRunId: number,
  finishedAt: string,
): number {
  return Number(
    db
      .prepare(
        "UPDATE ai_run SET state = 'cancelled', finished_at = ? WHERE ai_run_id = ? AND state = 'running'",
      )
      .run(finishedAt, aiRunId).changes,
  );
}

// running の実行の `stop_requested` を偽から真にだけ変える（DD-05 3章 ENT-009）。変えた行の数を返す。
export function requestRunStop(db: Database, aiRunId: number): number {
  return Number(
    db
      .prepare(
        "UPDATE ai_run SET stop_requested = 1 WHERE ai_run_id = ? AND state = 'running' AND stop_requested = 0",
      )
      .run(aiRunId).changes,
  );
}

// 止める求めがあるか（M24 が 1 秒ごとに読む。DD-02 3章 P06 手順 3）。
export function isRunStopRequested(db: Database, aiRunId: number): boolean {
  const row = db
    .prepare("SELECT stop_requested FROM ai_run WHERE ai_run_id = ?")
    .get(aiRunId);
  return row !== undefined && Number(row.stop_requested) === 1;
}

// 思考トレの反論か評価の実行を待ちに入れる（CR-038。DD-02 FN-061 手順 6、FN-062 手順 4・5）。作った実行ID を返す。
export function insertQueuedThinkingRun(
  db: Database,
  purpose: ThinkingRunPurpose,
  thinkingDate: string,
  attempt: number,
  createdAt: string,
): number {
  const result = db
    .prepare(
      "INSERT INTO ai_run (purpose, state, thinking_date, attempt, created_at) VALUES (?, 'queued', ?, ?, ?)",
    )
    .run(purpose, thinkingDate, attempt, createdAt);
  return Number(result.lastInsertRowid);
}

// 思考トレの日付と目的ごとに一番新しい実行（CR-038。DD-02 FN-061 手順 4）。無ければ null。
export function findLatestThinkingRun(
  db: Database,
  thinkingDate: string,
  purpose: ThinkingRunPurpose,
): AiRunRow | null {
  const row = db
    .prepare(
      `SELECT ${COLUMNS} FROM ai_run
        WHERE thinking_date = ? AND purpose = ?
        ORDER BY ai_run_id DESC LIMIT 1`,
    )
    .get(thinkingDate, purpose);
  return row === undefined ? null : toRow(row);
}
