-- 0008: 単語帳（CR-034。ENT-026 単語、ENT-027 単語の答え）のための表と索引（DD-03 2.2、3章、5章）。
-- 表を足すだけで、既存の表は変えない。外部キーの検査は止めない。sharpen の台帳 `docs/英単語ログ.md` の
-- 取り込みは、切り替えの日に管理のコマンド `vocab import` で1回する（このファイルではしない）。

-- ENT-026 単語
CREATE TABLE vocab_word (
  word_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  word TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (
    word <> '' AND length(word) <= 100 AND instr(word, char(10)) = 0 AND instr(word, '|') = 0
  ),
  meaning TEXT NOT NULL CHECK (
    meaning <> '' AND length(meaning) <= 200 AND instr(meaning, char(10)) = 0 AND instr(meaning, '|') = 0
  ),
  example TEXT NOT NULL CHECK (
    length(example) <= 300 AND instr(example, char(10)) = 0 AND instr(example, '|') = 0
  ),
  state TEXT NOT NULL CHECK (state IN ('unlearned', 'learning')),
  first_date TEXT NOT NULL CHECK (first_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  last_date TEXT CHECK (last_date IS NULL OR last_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  streak INTEGER NOT NULL DEFAULT 0 CHECK (streak >= 0),
  next_date TEXT CHECK (next_date IS NULL OR next_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  last_result TEXT NOT NULL DEFAULT '' CHECK (
    length(last_result) <= 300 AND instr(last_result, char(10)) = 0 AND instr(last_result, '|') = 0
  ),
  added_by TEXT NOT NULL CHECK (added_by IN ('sharpen', 'owner', 'import')),
  CHECK (state <> 'learning' OR (last_date IS NOT NULL AND next_date IS NOT NULL))
) STRICT;

CREATE INDEX vocab_word_due_ix ON vocab_word (state, next_date);

-- ENT-027 単語の答え（1回の答えごとに1行。観測を初日から取る）
CREATE TABLE vocab_answer (
  answer_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  word_id INTEGER NOT NULL
    REFERENCES vocab_word (word_id) ON DELETE CASCADE ON UPDATE RESTRICT,
  answered_at TEXT NOT NULL CHECK (
    answered_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]+09:00'
  ),
  answered_on TEXT NOT NULL CHECK (answered_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  kind TEXT NOT NULL CHECK (kind IN ('learned', 'answer', 'retry')),
  grade TEXT CHECK (grade IS NULL OR grade IN ('o', 'd', 'x')),
  given TEXT NOT NULL DEFAULT '' CHECK (length(given) <= 200),
  CHECK ((kind = 'learned') = (grade IS NULL))
) STRICT;

CREATE INDEX vocab_answer_day_ix ON vocab_answer (answered_on, word_id);
