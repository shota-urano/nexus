-- nexus:foreign-keys-off
-- 0016: 書き残しの種類に kura（蔵に入れる）と、蔵が取りに来るための配信元 kura-capture を足す
-- （CR-049。ENT-023、ENT-013、ENT-025。DD-03 2.2、5章）。
-- (1) `capture` を、`kind` の検査制約に `kura` を足した形で作り直す。`memo_followup` が参照するので、外部キーの検査を止めて当てる。
--     番号（brain-harness と蔵が NEXUS#番号 で覚えている）を使い回さないよう、自動採番の最後の番号も引き継ぐ。
-- (2) `sender_key` を、`sender` の検査制約に `kura-capture` を足した形で作り直す（0012 と同じ）。
-- (3) `notice` を、`sender` の検査制約に `kura-capture` を足した形で作り直す（0010 と同じ。失敗の知らせのため）。
-- どれも新しい表を作り、行を写し、古い表を消し、名前を替え、索引を作り直す。値は変えない（過去の try と neta もそのまま）。
-- 件数は数件〜数千件で、当てる時間は1秒未満の見込み。

-- (1) ENT-023 書き残し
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

-- (2) ENT-013 配信元の鍵
CREATE TABLE sender_key_new (
  sender TEXT NOT NULL PRIMARY KEY CHECK (
    sender IN ('brain-harness', 'sharpen', 'brain-research', 'brain-capture', 'vuln-watch', 'se', 'vogue', 'kura-capture')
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

-- (3) ENT-025 知らせ（内容 ENT-001 の種類 notice の中身）
CREATE TABLE notice_new (
  content_id INTEGER NOT NULL PRIMARY KEY
    REFERENCES content (content_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  sender TEXT NOT NULL CHECK (
    sender IN ('vuln-watch', 'brain-capture', 'sharpen', 'se', 'kura-capture')
  ),
  slug TEXT NOT NULL CHECK (
    slug <> ''
    AND length(slug) <= 200
    AND instr(slug, char(10)) = 0
    AND instr(slug, char(13)) = 0
  ),
  level TEXT NOT NULL CHECK (level IN ('alert', 'read')),
  -- 危険度（任意。脆弱性の知らせに送り元が付ける。取り込みの失敗などは空）
  severity TEXT CHECK (severity IS NULL OR severity IN ('critical', 'high', 'medium', 'low')),
  body_md TEXT NOT NULL CHECK (length(body_md) <= 100000),
  first_received_at TEXT NOT NULL CHECK (
    first_received_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  UNIQUE (sender, slug)
) STRICT;

INSERT INTO notice_new (content_id, sender, slug, level, severity, body_md, first_received_at)
SELECT content_id, sender, slug, level, severity, body_md, first_received_at FROM notice;

DROP TABLE notice;
ALTER TABLE notice_new RENAME TO notice;

CREATE INDEX notice_level_ix ON notice (level);
