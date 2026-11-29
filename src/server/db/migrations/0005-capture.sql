-- 0005: チャットからの書き残し（CR-031。ENT-023）のための変更（DD-03 2.2、3章、5章）。
-- (1) `sender_key` を、`sender` の検査制約に `brain-capture` を足した形で作り直す
--     （新しい表を作り、行を写し、古い表を消し、名前を替える）。`sender_key` を参照する表は無い。
-- (2) `capture` と、3章の索引を作る。
-- 既存データの変換: 表を作り直して行を写すだけで、値は変えない。`sender_key` は数件で、1秒未満の見込み。

-- (1) ENT-013 配信元の鍵
CREATE TABLE sender_key_new (
  sender TEXT NOT NULL PRIMARY KEY CHECK (
    sender IN ('brain-harness', 'sharpen', 'brain-research', 'brain-capture')
  ),
  key_hash TEXT NOT NULL UNIQUE CHECK (key_hash <> ''),
  issued_at TEXT NOT NULL CHECK (
    issued_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  )
) STRICT;

INSERT INTO sender_key_new (sender, key_hash, issued_at)
SELECT sender, key_hash, issued_at FROM sender_key;

DROP TABLE sender_key;
ALTER TABLE sender_key_new RENAME TO sender_key;

-- (2) ENT-023 書き残し
CREATE TABLE capture (
  capture_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('memo', 'try', 'neta')),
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
  CHECK ((content_id IS NULL) = (content_copy_json IS NULL)),
  CHECK (kind <> 'memo' OR content_id IS NOT NULL)
) STRICT;

CREATE INDEX capture_pending_ix ON capture (capture_id) WHERE taken_at IS NULL;
