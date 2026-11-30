-- 0010: 知らせの送り元に sharpen、se、dev-run を足す（CR-037。DD-03 2.2、5章）。
-- (1) `sender_key` を、`sender` の検査制約に `se`、`dev-run` を足した形で作り直す（0007 と同じ）。
-- (2) `notice` を、`sender` の検査制約に `sharpen`、`se`、`dev-run` を足した形で作り直し、索引を作り直す。
-- どちらも参照する表は無いので、外部キーの検査は止めない。値は変えない。件数は数件〜数千件で、当てる時間は1秒未満の見込み。

CREATE TABLE sender_key_new (
  sender TEXT NOT NULL PRIMARY KEY CHECK (
    sender IN ('brain-harness', 'sharpen', 'brain-research', 'brain-capture', 'vuln-watch', 'se', 'dev-run')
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
CREATE TABLE notice_new (
  content_id INTEGER NOT NULL PRIMARY KEY
    REFERENCES content (content_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  sender TEXT NOT NULL CHECK (
    sender IN ('vuln-watch', 'brain-capture', 'sharpen', 'se', 'dev-run')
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
