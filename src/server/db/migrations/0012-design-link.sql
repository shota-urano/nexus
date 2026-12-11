-- 0012: デザインのリンク（CR-043。ENT-032）のための変更（DD-03 2.2、3章、5章）。
-- (1) `sender_key` を、`sender` の検査制約に `vogue` を足した形で作り直す（0010 と同じ）。
--     参照する表は無いので、外部キーの検査は止めない。値は変えない。
-- (2) `design_link` と、3章の索引 `design_link_pending_ix` を作る。
-- `sender_key` は数件で、当てる時間は1秒未満の見込み。

-- (1) ENT-013 配信元の鍵
CREATE TABLE sender_key_new (
  sender TEXT NOT NULL PRIMARY KEY CHECK (
    sender IN ('brain-harness', 'sharpen', 'brain-research', 'brain-capture', 'vuln-watch', 'se', 'vogue')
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

-- (2) ENT-032 デザインのリンク
CREATE TABLE design_link (
  design_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  url TEXT NOT NULL UNIQUE CHECK (
    (lower(substr(url, 1, 7)) = 'http://' OR lower(substr(url, 1, 8)) = 'https://')
    AND length(url) <= 2048
    AND instr(url, ' ') = 0
    AND instr(url, char(9)) = 0
    AND instr(url, char(10)) = 0
    AND instr(url, char(13)) = 0
  ),
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  kind TEXT CHECK (kind IS NULL OR kind IN ('site', 'gallery', 'components', 'other')),
  created_at TEXT NOT NULL CHECK (
    created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  analyzed_at TEXT CHECK (
    analyzed_at IS NULL
    OR analyzed_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  detected_kind TEXT CHECK (
    detected_kind IS NULL OR detected_kind IN ('site', 'gallery', 'components', 'other')
  ),
  result_note TEXT CHECK (result_note IS NULL OR length(result_note) <= 1000),
  CHECK (analyzed_at IS NOT NULL OR (detected_kind IS NULL AND result_note IS NULL))
) STRICT;

CREATE INDEX design_link_pending_ix ON design_link (design_id) WHERE analyzed_at IS NULL;
