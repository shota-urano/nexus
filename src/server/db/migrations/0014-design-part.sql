-- 0014: パーツ図鑑（CR-045。ENT-034、ENT-035）のための変更（DD-03 2.2、5章）。
-- `design_part`（パーツの名前と説明）と `design_part_example`（パーツの実例の切り出した画像）を作る。
-- 実例は `entry_key` でデザインの解析結果（ENT-033）を指すが、外部キーにしない
-- （vogue は解析結果より先にパーツを送ることがあり、解析結果を置き換えても実例は残すため）。
-- 既存の表は変えないので、外部キーの検査は止めない。

-- ENT-034 パーツ
CREATE TABLE design_part (
  part_key TEXT NOT NULL PRIMARY KEY CHECK (
    length(part_key) BETWEEN 1 AND 40
    AND part_key GLOB '[a-z]*'
    AND NOT part_key GLOB '*[^a-zA-Z0-9-]*'
  ),
  name_ja TEXT NOT NULL CHECK (length(name_ja) BETWEEN 1 AND 40),
  name_en TEXT NOT NULL CHECK (length(name_en) BETWEEN 1 AND 60),
  description TEXT NOT NULL CHECK (length(description) BETWEEN 1 AND 200),
  part_group TEXT NOT NULL CHECK (part_group IN ('section', 'element')),
  sort_order INTEGER NOT NULL CHECK (sort_order BETWEEN 0 AND 999),
  received_at TEXT NOT NULL CHECK (
    received_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  updated_at TEXT NOT NULL CHECK (
    updated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  )
) STRICT;

-- ENT-035 パーツの実例
-- 画像は列の最後に置く（一覧で読まない）。パーツを消すと実例も消える。
CREATE TABLE design_part_example (
  part_key TEXT NOT NULL REFERENCES design_part (part_key) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position BETWEEN 1 AND 6),
  entry_key TEXT NOT NULL CHECK (
    length(entry_key) BETWEEN 1 AND 100
    AND entry_key GLOB '[a-z0-9]*'
    AND NOT entry_key GLOB '*[^a-z0-9._-]*'
  ),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  url TEXT NOT NULL CHECK (
    (lower(substr(url, 1, 7)) = 'http://' OR lower(substr(url, 1, 8)) = 'https://')
    AND length(url) <= 2048
    AND instr(url, ' ') = 0
    AND instr(url, char(9)) = 0
    AND instr(url, char(10)) = 0
    AND instr(url, char(13)) = 0
  ),
  image_type TEXT NOT NULL CHECK (image_type IN ('image/jpeg', 'image/webp')),
  image BLOB NOT NULL CHECK (length(image) BETWEEN 1 AND 307200),
  PRIMARY KEY (part_key, position),
  UNIQUE (part_key, entry_key)
) STRICT;
