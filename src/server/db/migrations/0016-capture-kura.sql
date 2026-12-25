-- nexus:foreign-keys-off
-- 0016: 書き残しの種類に kura（蔵に入れる）を足す（CR-049。ENT-023。DD-03 2.2、5章）。
-- `capture` の検査制約を変えるので作り直す（新しい表を作り、行を写し、古い表を消し、名前を替え、索引を作り直す）。
-- `memo_followup` が `capture` を参照するので、外部キーの検査を止めて当てる。値は変えない（過去の try と neta もそのまま）。
-- 番号（brain-harness が NEXUS#番号 で覚えている）を使い回さないよう、自動採番の最後の番号も引き継ぐ。
-- 件数は数十件で、当てる時間は1秒未満の見込み。

CREATE TABLE capture_new (
  capture_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('memo', 'try', 'neta', 'kura')),
  body_text TEXT NOT NULL CHECK (body_text <> '' AND length(body_text) <= 4000),
  content_id INTEGER
    REFERENCES content (content_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  content_copy_json TEXT CHECK (
    content_copy_json IS NULL OR json_valid(content_copy_json)
  ),
  created_at TEXT NOT NULL CHECK (
    created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  taken_at TEXT CHECK (
    taken_at IS NULL
    OR taken_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  conversation_id INTEGER
    REFERENCES conversation (conversation_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CHECK ((content_id IS NULL) = (content_copy_json IS NULL)),
  CHECK (kind <> 'memo' OR content_id IS NOT NULL)
) STRICT;

INSERT INTO capture_new (
  capture_id, kind, body_text, content_id, content_copy_json, created_at, taken_at, conversation_id
)
SELECT
  capture_id, kind, body_text, content_id, content_copy_json, created_at, taken_at, conversation_id
FROM capture;

-- 行を写しただけでは、最後の番号が今ある行の最大になるので、元の値に直す。
DELETE FROM sqlite_sequence WHERE name = 'capture_new';
INSERT INTO sqlite_sequence (name, seq)
SELECT 'capture_new', seq FROM sqlite_sequence WHERE name = 'capture';

DROP TABLE capture;
ALTER TABLE capture_new RENAME TO capture;

CREATE INDEX capture_pending_ix ON capture (capture_id) WHERE taken_at IS NULL;
CREATE INDEX capture_conversation_ix ON capture (conversation_id)
  WHERE conversation_id IS NOT NULL;
