-- 0007: 知らせ（CR-033。ENT-025）のための表と索引、配信元 vuln-watch（DD-03 2.2、3章、5章）。
-- `sender_key` を、`sender` の検査制約に `vuln-watch` を足した形で作り直す（新しい表を作り、行を写し、
-- 古い表を消し、名前を替える）。`sender_key` を参照する表は無いので、外部キーの検査は止めない。
-- 件数は `sender_key` が数件で、当てる時間は1秒未満の見込み。既存の値は変えない。

CREATE TABLE sender_key_new (
  sender TEXT NOT NULL PRIMARY KEY CHECK (
    sender IN ('brain-harness', 'sharpen', 'brain-research', 'brain-capture', 'vuln-watch')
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

-- ENT-025 知らせ（内容 ENT-001 の種類 notice の中身）
CREATE TABLE notice (
  content_id INTEGER NOT NULL PRIMARY KEY
    REFERENCES content (content_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  sender TEXT NOT NULL CHECK (sender IN ('vuln-watch', 'brain-capture')),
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

CREATE INDEX notice_level_ix ON notice (level);
