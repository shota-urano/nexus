-- nexus:foreign-keys-off
-- 0011: 思考トレ（CR-038。ENT-030 お題、ENT-031 思考トレの記録）のための表と、AI の実行（ENT-009）の目的に
-- 反論（adversary）と評価（judge）と、思考トレの日付を足す（DD-03 2.2、3章、5章）。
-- `ai_run` は検査制約を変えるので作り直す（新しい表を作り、行を写し、古い表を消し、名前を替え、索引を作り直す）。
-- 値は変えない。`ai_run` は1年分で数千件の見込みで、当てる時間は数秒の見込み。

-- ENT-030 お題
CREATE TABLE thinking_topic (
  thinking_date TEXT NOT NULL PRIMARY KEY CHECK (thinking_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  kind TEXT NOT NULL CHECK (
    kind IN ('question', 'judgment', 'taste', 'refutation', 'connection')
  ),
  theme TEXT NOT NULL CHECK (
    theme <> ''
    AND length(theme) <= 200
    AND instr(theme, char(10)) = 0
    AND instr(theme, char(13)) = 0
  ),
  topic_md TEXT NOT NULL CHECK (topic_md <> '' AND length(topic_md) <= 8000),
  answer_format_md TEXT NOT NULL CHECK (
    answer_format_md <> '' AND length(answer_format_md) <= 4000
  ),
  evidence_md TEXT CHECK (evidence_md IS NULL OR length(evidence_md) <= 60000),
  adversary_role_md TEXT NOT NULL CHECK (
    adversary_role_md <> '' AND length(adversary_role_md) <= 40000
  ),
  judge_role_md TEXT NOT NULL CHECK (
    judge_role_md <> '' AND length(judge_role_md) <= 40000
  ),
  weakness_log_md TEXT CHECK (
    weakness_log_md IS NULL OR length(weakness_log_md) <= 20000
  ),
  received_at TEXT NOT NULL CHECK (received_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00')
) STRICT;

-- ENT-031 思考トレの記録
CREATE TABLE thinking_record (
  thinking_date TEXT NOT NULL PRIMARY KEY
    REFERENCES thinking_topic (thinking_date) ON DELETE RESTRICT ON UPDATE RESTRICT,
  opened_at TEXT NOT NULL CHECK (opened_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'),
  v1_text TEXT CHECK (v1_text IS NULL OR (v1_text <> '' AND length(v1_text) <= 4000)),
  v1_confidence INTEGER CHECK (
    v1_confidence IS NULL OR (v1_confidence BETWEEN 0 AND 100 AND v1_confidence % 10 = 0)
  ),
  v1_locked_at TEXT CHECK (v1_locked_at IS NULL OR v1_locked_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'),
  adversary_md TEXT NOT NULL DEFAULT '' CHECK (length(adversary_md) <= 100000),
  adversary_done_at TEXT CHECK (adversary_done_at IS NULL OR adversary_done_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'),
  v2_text TEXT CHECK (v2_text IS NULL OR (v2_text <> '' AND length(v2_text) <= 4000)),
  v2_confidence INTEGER CHECK (
    v2_confidence IS NULL OR (v2_confidence BETWEEN 0 AND 100 AND v2_confidence % 10 = 0)
  ),
  v2_locked_at TEXT CHECK (v2_locked_at IS NULL OR v2_locked_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'),
  evaluation_md TEXT NOT NULL DEFAULT '' CHECK (length(evaluation_md) <= 100000),
  evaluation_done_at TEXT CHECK (evaluation_done_at IS NULL OR evaluation_done_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'),
  weakness_draft TEXT NOT NULL DEFAULT '' CHECK (length(weakness_draft) <= 200),
  weakness TEXT CHECK (
    weakness IS NULL
    OR (
      weakness <> ''
      AND length(weakness) <= 200
      AND instr(weakness, char(10)) = 0
      AND instr(weakness, char(13)) = 0
    )
  ),
  completed_at TEXT CHECK (completed_at IS NULL OR completed_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'),
  -- 3つとも空か3つとも値（v1、v2）。段の順を守る（BD-07 ENT-031 の一貫性の規則）。
  CHECK ((v1_text IS NULL) = (v1_confidence IS NULL) AND (v1_text IS NULL) = (v1_locked_at IS NULL)),
  CHECK ((v2_text IS NULL) = (v2_confidence IS NULL) AND (v2_text IS NULL) = (v2_locked_at IS NULL)),
  CHECK (adversary_done_at IS NULL OR v1_locked_at IS NOT NULL),
  CHECK (v2_locked_at IS NULL OR adversary_done_at IS NOT NULL),
  CHECK (evaluation_done_at IS NULL OR v2_locked_at IS NOT NULL),
  CHECK ((weakness IS NULL) = (completed_at IS NULL)),
  CHECK (completed_at IS NULL OR evaluation_done_at IS NOT NULL)
) STRICT;

-- ENT-009 AI の実行（目的に adversary、judge と思考トレの日付を足す）
CREATE TABLE ai_run_new (
  ai_run_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  purpose TEXT NOT NULL CHECK (
    purpose IN ('answer', 'relate', 'summarize', 'adversary', 'judge')
  ),
  state TEXT NOT NULL DEFAULT 'queued' CHECK (
    state IN ('queued', 'running', 'done', 'failed', 'cancelled')
  ),
  reply_message_id INTEGER
    REFERENCES message (message_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  summary_conversation_id INTEGER
    REFERENCES conversation (conversation_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  relate_delivery_id INTEGER
    REFERENCES delivery (delivery_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  -- 思考トレの反論と評価の日付（CR-038）
  thinking_date TEXT
    REFERENCES thinking_record (thinking_date) ON DELETE RESTRICT ON UPDATE RESTRICT,
  attempt INTEGER NOT NULL DEFAULT 1 CHECK (attempt >= 1),
  created_at TEXT NOT NULL CHECK (
    created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  started_at TEXT CHECK (
    started_at IS NULL
    OR started_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  finished_at TEXT CHECK (
    finished_at IS NULL
    OR finished_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  failure_reason TEXT,
  stop_requested INTEGER NOT NULL DEFAULT 0 CHECK (stop_requested IN (0, 1)),
  web_search_count INTEGER NOT NULL DEFAULT 0 CHECK (web_search_count >= 0),
  web_fetch_count INTEGER NOT NULL DEFAULT 0 CHECK (web_fetch_count >= 0),
  folder_read_count INTEGER NOT NULL DEFAULT 0 CHECK (folder_read_count >= 0),
  CHECK (
    state NOT IN ('running', 'done', 'failed') OR started_at IS NOT NULL
  ),
  CHECK (
    state NOT IN ('done', 'failed', 'cancelled') OR finished_at IS NOT NULL
  ),
  CHECK (
    state <> 'failed'
    OR (failure_reason IS NOT NULL AND failure_reason <> '')
  ),
  -- 目的に合う1つだけを持つ（BD-07 ENT-009 の一貫性の規則。思考トレの日付は CR-038）。
  CHECK (
    (
      purpose = 'answer'
      AND reply_message_id IS NOT NULL
      AND summary_conversation_id IS NULL
      AND relate_delivery_id IS NULL
      AND thinking_date IS NULL
    )
    OR (
      purpose = 'summarize'
      AND reply_message_id IS NULL
      AND summary_conversation_id IS NOT NULL
      AND relate_delivery_id IS NULL
      AND thinking_date IS NULL
    )
    OR (
      purpose = 'relate'
      AND reply_message_id IS NULL
      AND summary_conversation_id IS NULL
      AND relate_delivery_id IS NOT NULL
      AND thinking_date IS NULL
    )
    OR (
      purpose IN ('adversary', 'judge')
      AND reply_message_id IS NULL
      AND summary_conversation_id IS NULL
      AND relate_delivery_id IS NULL
      AND thinking_date IS NOT NULL
    )
  )
) STRICT;

INSERT INTO ai_run_new (
  ai_run_id, purpose, state, reply_message_id, summary_conversation_id, relate_delivery_id,
  attempt, created_at, started_at, finished_at, failure_reason, stop_requested,
  web_search_count, web_fetch_count, folder_read_count
)
SELECT
  ai_run_id, purpose, state, reply_message_id, summary_conversation_id, relate_delivery_id,
  attempt, created_at, started_at, finished_at, failure_reason, stop_requested,
  web_search_count, web_fetch_count, folder_read_count
FROM ai_run;

DROP TABLE ai_run;
ALTER TABLE ai_run_new RENAME TO ai_run;

CREATE INDEX ai_run_queue_ix ON ai_run (state, purpose, created_at);
CREATE INDEX ai_run_reply_ix ON ai_run (reply_message_id);
CREATE INDEX ai_run_summary_ix ON ai_run (summary_conversation_id);
CREATE INDEX ai_run_delivery_ix ON ai_run (relate_delivery_id);
CREATE INDEX ai_run_finished_ix ON ai_run (state, finished_at);
CREATE INDEX ai_run_created_ix ON ai_run (created_at);
CREATE INDEX ai_run_thinking_ix ON ai_run (thinking_date, purpose);
