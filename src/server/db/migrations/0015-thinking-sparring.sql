-- nexus:foreign-keys-off
-- 0015: 思考トレの壁打ち（CR-046。教養×Thinking 統合設計 3・9 節）のための変更（DD-03 2.2、5章）。
-- - お題（ENT-030）: 種目に目的トレ（purpose）・つながりトレ（linkage）・仕組みトレ（mechanism）を足す。
--   壁打ち役の指示 `sparring_role_md`、今日の本質 `essence_md`、前の日の採点 `previous_score_md` を足す。
--   壁打ち役の指示があるお題は壁打ちの回、無いお題は今までの回（反論1回と評価）で、反論役と評価役の指示は今までの回だけ要る。
-- - 記録（ENT-031）: 壁打ちの回は反論と評価を通らずに v2 と完了に進むので、段の順の規則を直す。
--   時計の最後の入力の時刻 `last_activity_at` と、弱点1行の案ができた時刻 `weakness_draft_done_at` を足す。
-- - 壁打ちの発言 `thinking_turn` と、時計の中断 `thinking_pause` を作る。
-- - AI の実行（ENT-009）: 目的に壁打ちの発言（sparring）と弱点1行の案（weakness）を足す。
-- 3つの表は検査制約を変えるので作り直す（新しい表を作り、行を写し、古い表を消し、名前を替え、索引を作り直す）。値は変えない。

-- ENT-030 お題
CREATE TABLE thinking_topic_new (
  thinking_date TEXT NOT NULL PRIMARY KEY CHECK (thinking_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  kind TEXT NOT NULL CHECK (
    kind IN (
      'question', 'judgment', 'taste', 'refutation', 'connection',
      'purpose', 'linkage', 'mechanism'
    )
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
  adversary_role_md TEXT CHECK (
    adversary_role_md IS NULL OR (adversary_role_md <> '' AND length(adversary_role_md) <= 40000)
  ),
  judge_role_md TEXT CHECK (
    judge_role_md IS NULL OR (judge_role_md <> '' AND length(judge_role_md) <= 40000)
  ),
  sparring_role_md TEXT CHECK (
    sparring_role_md IS NULL OR (sparring_role_md <> '' AND length(sparring_role_md) <= 40000)
  ),
  essence_md TEXT CHECK (essence_md IS NULL OR (essence_md <> '' AND length(essence_md) <= 20000)),
  previous_score_md TEXT CHECK (
    previous_score_md IS NULL OR (previous_score_md <> '' AND length(previous_score_md) <= 8000)
  ),
  weakness_log_md TEXT CHECK (
    weakness_log_md IS NULL OR length(weakness_log_md) <= 20000
  ),
  received_at TEXT NOT NULL CHECK (received_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'),
  -- 壁打ちの回か、反論役と評価役の両方がある今までの回（CR-046）。
  CHECK (
    sparring_role_md IS NOT NULL
    OR (adversary_role_md IS NOT NULL AND judge_role_md IS NOT NULL)
  )
) STRICT;

INSERT INTO thinking_topic_new (
  thinking_date, kind, theme, topic_md, answer_format_md, evidence_md,
  adversary_role_md, judge_role_md, weakness_log_md, received_at
)
SELECT
  thinking_date, kind, theme, topic_md, answer_format_md, evidence_md,
  adversary_role_md, judge_role_md, weakness_log_md, received_at
FROM thinking_topic;

DROP TABLE thinking_topic;
ALTER TABLE thinking_topic_new RENAME TO thinking_topic;

-- ENT-031 思考トレの記録
CREATE TABLE thinking_record_new (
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
  weakness_draft_done_at TEXT CHECK (weakness_draft_done_at IS NULL OR weakness_draft_done_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'),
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
  -- 時計の最後の入力（本人の入力か AI の発言）の時刻（CR-046）。
  last_activity_at TEXT CHECK (last_activity_at IS NULL OR last_activity_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'),
  -- 3つとも空か3つとも値（v1、v2）。段の順を守る（BD-07 ENT-031 の一貫性の規則）。
  -- 今までの回の「v2 は反論の後」「完了は評価の後」は M45 が守る（壁打ちの回は反論と評価を通らない。CR-046）。
  CHECK ((v1_text IS NULL) = (v1_confidence IS NULL) AND (v1_text IS NULL) = (v1_locked_at IS NULL)),
  CHECK ((v2_text IS NULL) = (v2_confidence IS NULL) AND (v2_text IS NULL) = (v2_locked_at IS NULL)),
  CHECK (adversary_done_at IS NULL OR v1_locked_at IS NOT NULL),
  CHECK (v2_locked_at IS NULL OR v1_locked_at IS NOT NULL),
  CHECK (evaluation_done_at IS NULL OR v2_locked_at IS NOT NULL),
  CHECK (weakness_draft_done_at IS NULL OR v2_locked_at IS NOT NULL),
  CHECK ((weakness IS NULL) = (completed_at IS NULL)),
  CHECK (completed_at IS NULL OR v2_locked_at IS NOT NULL)
) STRICT;

INSERT INTO thinking_record_new (
  thinking_date, opened_at, v1_text, v1_confidence, v1_locked_at, adversary_md, adversary_done_at,
  v2_text, v2_confidence, v2_locked_at, evaluation_md, evaluation_done_at, weakness_draft,
  weakness, completed_at
)
SELECT
  thinking_date, opened_at, v1_text, v1_confidence, v1_locked_at, adversary_md, adversary_done_at,
  v2_text, v2_confidence, v2_locked_at, evaluation_md, evaluation_done_at, weakness_draft,
  weakness, completed_at
FROM thinking_record;

DROP TABLE thinking_record;
ALTER TABLE thinking_record_new RENAME TO thinking_record;

-- 壁打ちの発言（CR-046）。本人（self）は書いた時刻、AI（ai）はできた時刻を `done_at` に持つ。
-- AI の発言は待ちに入れたときに空の行を作り、届いた分を置き換え、できたら `done_at` を入れる。
CREATE TABLE thinking_turn (
  thinking_date TEXT NOT NULL
    REFERENCES thinking_record (thinking_date) ON DELETE RESTRICT ON UPDATE RESTRICT,
  seq INTEGER NOT NULL CHECK (seq >= 1),
  speaker TEXT NOT NULL CHECK (speaker IN ('self', 'ai')),
  body TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 4000),
  created_at TEXT NOT NULL CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'),
  done_at TEXT CHECK (done_at IS NULL OR done_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'),
  CHECK (speaker = 'ai' OR (body <> '' AND done_at IS NOT NULL)),
  PRIMARY KEY (thinking_date, seq)
) STRICT;

-- 時計の中断（CR-046）。本人が押した中断（manual）と、10分の無入力で止まったとみなした間（idle）。
-- 再開していない中断は `resumed_at` が空（1つの日付に1つまで）。
CREATE TABLE thinking_pause (
  thinking_date TEXT NOT NULL
    REFERENCES thinking_record (thinking_date) ON DELETE RESTRICT ON UPDATE RESTRICT,
  seq INTEGER NOT NULL CHECK (seq >= 1),
  reason TEXT NOT NULL CHECK (reason IN ('manual', 'idle')),
  paused_at TEXT NOT NULL CHECK (paused_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'),
  resumed_at TEXT CHECK (resumed_at IS NULL OR resumed_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'),
  CHECK (resumed_at IS NULL OR resumed_at >= paused_at),
  PRIMARY KEY (thinking_date, seq)
) STRICT;

CREATE UNIQUE INDEX thinking_pause_open_ix ON thinking_pause (thinking_date) WHERE resumed_at IS NULL;

-- ENT-009 AI の実行（目的に壁打ちの発言 sparring と弱点1行の案 weakness を足す）
CREATE TABLE ai_run_new (
  ai_run_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  purpose TEXT NOT NULL CHECK (
    purpose IN ('answer', 'relate', 'summarize', 'adversary', 'judge', 'sparring', 'weakness')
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
  -- 思考トレの日付（CR-038。壁打ちと弱点1行の案は CR-046）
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
      purpose IN ('adversary', 'judge', 'sparring', 'weakness')
      AND reply_message_id IS NULL
      AND summary_conversation_id IS NULL
      AND relate_delivery_id IS NULL
      AND thinking_date IS NOT NULL
    )
  )
) STRICT;

INSERT INTO ai_run_new (
  ai_run_id, purpose, state, reply_message_id, summary_conversation_id, relate_delivery_id,
  thinking_date, attempt, created_at, started_at, finished_at, failure_reason, stop_requested,
  web_search_count, web_fetch_count, folder_read_count
)
SELECT
  ai_run_id, purpose, state, reply_message_id, summary_conversation_id, relate_delivery_id,
  thinking_date, attempt, created_at, started_at, finished_at, failure_reason, stop_requested,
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
