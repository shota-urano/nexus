-- 0009: Books（CR-036。ENT-028 教材の候補の一覧、ENT-029 教材の候補）のための表と索引（DD-03 2.2、3章、5章）。
-- 既存の表は変えないので、外部キーの検査は止めない。sharpen の鍵に IF-017、IF-018 を足すのは M12 の一覧だけで、
-- `sender_key` は変えない。

-- ENT-028 教材の候補の一覧（内容 ENT-001 の種類 books の中身）
CREATE TABLE books_list (
  content_id INTEGER NOT NULL PRIMARY KEY
    REFERENCES content (content_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  month TEXT NOT NULL UNIQUE CHECK (
    month GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'
    AND substr(month, 6, 2) BETWEEN '01' AND '12'
  ),
  first_received_at TEXT NOT NULL CHECK (
    first_received_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  )
) STRICT;

-- ENT-029 教材の候補
CREATE TABLE books_candidate (
  candidate_row_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  content_id INTEGER NOT NULL
    REFERENCES books_list (content_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  candidate_key TEXT NOT NULL CHECK (
    length(candidate_key) BETWEEN 1 AND 64
    AND candidate_key NOT GLOB '*[^A-Za-z0-9._-]*'
  ),
  position INTEGER NOT NULL CHECK (position >= 0),
  lane TEXT NOT NULL CHECK (lane IN ('liberal', 'en')),
  theme TEXT NOT NULL CHECK (
    theme <> ''
    AND length(theme) <= 100
    AND instr(theme, char(10)) = 0
    AND instr(theme, char(13)) = 0
  ),
  title TEXT NOT NULL CHECK (
    title <> ''
    AND length(title) <= 200
    AND instr(title, char(10)) = 0
    AND instr(title, char(13)) = 0
  ),
  author TEXT NOT NULL DEFAULT '' CHECK (
    length(author) <= 200
    AND instr(author, char(10)) = 0
    AND instr(author, char(13)) = 0
  ),
  published_year INTEGER CHECK (
    published_year IS NULL OR published_year BETWEEN 1000 AND 2100
  ),
  kind TEXT NOT NULL CHECK (kind IN ('book', 'doc', 'paper', 'course')),
  reason_md TEXT NOT NULL CHECK (reason_md <> '' AND length(reason_md) <= 4000),
  score REAL CHECK (score IS NULL OR score BETWEEN 0 AND 100),
  url TEXT CHECK (
    url IS NULL
    OR ((url GLOB 'http://*' OR url GLOB 'https://*') AND length(url) <= 2000)
  ),
  selection TEXT NOT NULL DEFAULT 'undecided' CHECK (
    selection IN ('undecided', 'read', 'skip')
  ),
  selected_at TEXT CHECK (
    selected_at IS NULL
    OR selected_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  -- 未選択なら選んだ日時は空、読むか要らないなら選んだ日時がある（BD-07 ENT-029 の一貫性の規則）。
  CHECK ((selection = 'undecided') = (selected_at IS NULL)),
  UNIQUE (content_id, candidate_key)
) STRICT;

CREATE INDEX books_candidate_order_ix ON books_candidate (content_id, lane, position);
