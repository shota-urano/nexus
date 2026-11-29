-- 0006: メモの続き（CR-032。ENT-024）のための表と索引、書き残しを残した会話（DD-03 2.2、3章、5章）。
-- 既存の `/memo` の書き残しには、候補待ちのメモの続きを作る。既存の書き残しの会話は空のまま
-- （件数は数件で、1秒未満の見込み）。

-- ENT-023 書き残しに、残した会話を足す（会話の中に出すため。AI に渡す文脈には入れない。Q-117、Q-113 の答えの変更）
ALTER TABLE capture ADD COLUMN conversation_id INTEGER
  REFERENCES conversation (conversation_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX capture_conversation_ix ON capture (conversation_id)
  WHERE conversation_id IS NOT NULL;

-- ENT-024 メモの続き
CREATE TABLE memo_followup (
  capture_id INTEGER NOT NULL PRIMARY KEY
    REFERENCES capture (capture_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  state TEXT NOT NULL CHECK (
    state IN ('awaiting_candidates', 'awaiting_restatement', 'awaiting_recall', 'done')
  ),
  candidates_json TEXT CHECK (
    candidates_json IS NULL
    OR (
      json_valid(candidates_json)
      AND json_type(candidates_json) = 'array'
      AND json_array_length(candidates_json) BETWEEN 1 AND 3
    )
  ),
  candidates_at TEXT CHECK (
    candidates_at IS NULL
    OR candidates_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  restatement_text TEXT CHECK (
    restatement_text IS NULL
    OR (restatement_text <> '' AND length(restatement_text) <= 1000)
  ),
  no_concept INTEGER NOT NULL DEFAULT 0 CHECK (no_concept IN (0, 1)),
  restated_at TEXT CHECK (
    restated_at IS NULL
    OR restated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  restatement_taken_at TEXT CHECK (
    restatement_taken_at IS NULL
    OR restatement_taken_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  recalls_json TEXT CHECK (
    recalls_json IS NULL
    OR (
      json_valid(recalls_json)
      AND json_type(recalls_json) = 'array'
      AND json_array_length(recalls_json) <= 3
    )
  ),
  draft_md TEXT CHECK (draft_md IS NULL OR length(draft_md) <= 4000),
  completed_at TEXT CHECK (
    completed_at IS NULL
    OR completed_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  CHECK (NOT (no_concept = 1 AND restatement_text IS NOT NULL)),
  CHECK (NOT (no_concept = 1 AND draft_md IS NOT NULL)),
  CHECK ((candidates_json IS NULL) = (candidates_at IS NULL)),
  CHECK (
    (restated_at IS NULL) = (restatement_text IS NULL AND no_concept = 0)
  ),
  CHECK (state <> 'awaiting_candidates' OR candidates_json IS NULL),
  CHECK (state = 'awaiting_candidates' OR candidates_json IS NOT NULL),
  CHECK (
    state NOT IN ('awaiting_recall', 'done') OR restated_at IS NOT NULL
  ),
  CHECK (
    (state = 'done') = (completed_at IS NOT NULL AND recalls_json IS NOT NULL)
  ),
  CHECK (state <> 'done' OR restatement_taken_at IS NOT NULL)
) STRICT;

CREATE INDEX memo_followup_state_ix ON memo_followup (state, restatement_taken_at);

INSERT INTO memo_followup (capture_id, state)
SELECT capture_id, 'awaiting_candidates' FROM capture WHERE kind = 'memo';
