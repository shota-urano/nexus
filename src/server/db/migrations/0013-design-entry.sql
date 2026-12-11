-- 0013: デザインの解析結果（CR-044。ENT-033）のための変更（DD-03 2.2、3章、5章）。
-- `design_entry` と、3章の索引 `design_entry_received_ix` を作る。
-- 既存の表は変えないので、外部キーの検査は止めない。`sender_key` は変えない
-- （vogue の鍵に IF-022 を足すのは M12 の表だけ）。

-- ENT-033 デザインの解析結果
-- スクリーンショットは列の最後に置く（一覧で読まない）。
CREATE TABLE design_entry (
  entry_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  entry_key TEXT NOT NULL UNIQUE CHECK (
    length(entry_key) BETWEEN 1 AND 100
    AND entry_key GLOB '[a-z0-9]*'
    AND NOT entry_key GLOB '*[^a-z0-9._-]*'
  ),
  source TEXT NOT NULL CHECK (source IN ('nexus', 'vogue')),
  design_id INTEGER UNIQUE REFERENCES design_link (design_id),
  url TEXT NOT NULL CHECK (
    (lower(substr(url, 1, 7)) = 'http://' OR lower(substr(url, 1, 8)) = 'https://')
    AND length(url) <= 2048
    AND instr(url, ' ') = 0
    AND instr(url, char(9)) = 0
    AND instr(url, char(10)) = 0
    AND instr(url, char(13)) = 0
  ),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  kind TEXT NOT NULL CHECK (kind IN ('site', 'gallery', 'components', 'other')),
  tastes_json TEXT NOT NULL CHECK (
    json_valid(tastes_json)
    AND json_type(tastes_json) = 'array'
    AND json_array_length(tastes_json) BETWEEN 1 AND 10
  ),
  summary TEXT NOT NULL CHECK (length(summary) BETWEEN 1 AND 400),
  parts_json TEXT NOT NULL DEFAULT '[]' CHECK (
    json_valid(parts_json)
    AND json_type(parts_json) = 'array'
    AND json_array_length(parts_json) <= 30
  ),
  received_at TEXT NOT NULL CHECK (
    received_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  updated_at TEXT NOT NULL CHECK (
    updated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  screenshot_type TEXT CHECK (
    screenshot_type IS NULL OR screenshot_type IN ('image/jpeg', 'image/webp')
  ),
  screenshot BLOB CHECK (screenshot IS NULL OR length(screenshot) <= 307200),
  CHECK ((screenshot IS NULL) = (screenshot_type IS NULL)),
  CHECK (
    (source = 'nexus' AND design_id IS NOT NULL AND entry_key = 'nexus-' || design_id)
    OR (source = 'vogue' AND design_id IS NULL AND substr(entry_key, 1, 6) <> 'nexus-')
  )
) STRICT;

CREATE INDEX design_entry_received_ix ON design_entry (received_at DESC, entry_id DESC);
