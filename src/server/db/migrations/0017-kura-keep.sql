-- 0017: 記事の画面のアイコンから蔵に入れた物と、その一言（CR-050。ENT-036、ENT-037。DD-03 2.2、5章）。
-- 1つの内容につき1行で「今どうしたいか」を持ち、変わるたびに `revision` を1つ増やす。蔵は `taken_revision` より新しい行を
-- 読み、渡された `revision` をそのまま返す。渡した後に本人がまた変えても、変わった分は次の回に渡る。
CREATE TABLE kura_keep (
  content_id INTEGER NOT NULL PRIMARY KEY
    REFERENCES content (content_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  -- 蔵が同じ物だと見分ける名前。内容ID は DB を控えから戻すと別の内容に付き直ることがあるので、乱数にする。
  keep_key TEXT NOT NULL UNIQUE CHECK (length(keep_key) = 16),
  content_copy_json TEXT NOT NULL CHECK (json_valid(content_copy_json)),
  is_kept INTEGER NOT NULL CHECK (is_kept IN (0, 1)),
  kept_at TEXT NOT NULL CHECK (
    kept_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  -- 蔵に最後に渡した版。0 はまだ1度も渡していない（取り消したら、渡さない）。
  handed_revision INTEGER NOT NULL DEFAULT 0 CHECK (handed_revision BETWEEN 0 AND revision),
  -- 蔵が受け取りを返した版。
  taken_revision INTEGER NOT NULL DEFAULT 0 CHECK (taken_revision BETWEEN 0 AND handed_revision)
) STRICT;

CREATE TABLE kura_keep_note (
  note_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  content_id INTEGER NOT NULL
    REFERENCES kura_keep (content_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  body_text TEXT NOT NULL CHECK (trim(body_text) <> '' AND length(body_text) <= 4000),
  created_at TEXT NOT NULL CHECK (
    created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  -- 同じ一言は1回だけ残す（送り直しで重ならない）。
  UNIQUE (content_id, body_text)
) STRICT;
