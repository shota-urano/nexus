-- 0004: 本質（sharpen の教養レーン。CR-026）のための表と索引（DD-03 2.1、2.2、3章、5章）。
-- ENT-016 本質のセット（4コマの画像の列を含む）と ENT-017 本質の答え（返った採点の列を含む）を作る。
-- 既存の表は変えないので、外部キーの検査は止めない。
-- 既存データの変換: 該当なし（cerebellum にある今までの教養の記録は取り込まない。Q-110 の答え）。

-- ENT-016 本質のセット
CREATE TABLE essence_set (
  content_id INTEGER NOT NULL PRIMARY KEY
    REFERENCES content (content_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  unit_title TEXT NOT NULL CHECK (unit_title <> ''),
  lesson_body_md TEXT NOT NULL CHECK (lesson_body_md <> ''),
  closing_md TEXT,
  problems_json TEXT NOT NULL CHECK (
    json_valid(problems_json)
    AND json_type(problems_json) = 'array'
    AND json_array_length(problems_json) BETWEEN 1 AND 60
  ),
  raw_payload_json TEXT NOT NULL CHECK (json_valid(raw_payload_json)),
  image_media_type TEXT CHECK (
    image_media_type IS NULL
    OR image_media_type IN ('image/jpeg', 'image/png')
  ),
  image_data BLOB CHECK (image_data IS NULL OR length(image_data) <= 2097152),
  image_received_at TEXT CHECK (
    image_received_at IS NULL
    OR image_received_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  CHECK (
    (image_media_type IS NULL AND image_data IS NULL AND image_received_at IS NULL)
    OR (image_media_type IS NOT NULL AND image_data IS NOT NULL AND image_received_at IS NOT NULL)
  )
) STRICT;

-- ENT-017 本質の答え
CREATE TABLE essence_answer (
  content_id INTEGER NOT NULL PRIMARY KEY
    REFERENCES essence_set (content_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  answers_json TEXT NOT NULL CHECK (
    json_valid(answers_json) AND json_type(answers_json) = 'array'
  ),
  completed_at TEXT NOT NULL CHECK (
    completed_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  grading_json TEXT CHECK (
    grading_json IS NULL
    OR (json_valid(grading_json) AND json_type(grading_json) = 'array')
  ),
  graded_at TEXT CHECK (
    graded_at IS NULL
    OR graded_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  CHECK ((grading_json IS NULL) = (graded_at IS NULL))
) STRICT;

CREATE UNIQUE INDEX content_essence_date_uq ON content (kind, target_date)
  WHERE kind = 'essence';
