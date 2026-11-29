import type { Database } from "../db/connection";

// ENT-026 単語（DD-03 `vocab_word`）と ENT-027 単語の答え（`vocab_answer`）の読み書き
// （DD-01 M22。DD-02 FN-051〜FN-055。CR-034）。

export interface VocabWordRow {
  wordId: number;
  word: string;
  meaning: string;
  example: string;
  state: string;
  firstDate: string;
  lastDate: string | null;
  streak: number;
  nextDate: string | null;
  lastResult: string;
  addedBy: string;
}

const COLUMNS =
  "word_id, word, meaning, example, state, first_date, last_date, streak, next_date, last_result, added_by";

function toRow(row: Record<string, unknown>): VocabWordRow {
  const text = (value: unknown) => (value as string | null) ?? null;
  return {
    wordId: Number(row.word_id),
    word: String(row.word),
    meaning: String(row.meaning),
    example: String(row.example),
    state: String(row.state),
    firstDate: String(row.first_date),
    lastDate: text(row.last_date),
    streak: Number(row.streak),
    nextDate: text(row.next_date),
    lastResult: String(row.last_result),
    addedBy: String(row.added_by),
  };
}

export function listVocabWordRows(db: Database): VocabWordRow[] {
  return db
    .prepare(`SELECT ${COLUMNS} FROM vocab_word ORDER BY word_id`)
    .all()
    .map(toRow);
}

export function countVocabWords(db: Database): number {
  return Number(
    (db.prepare("SELECT COUNT(*) AS n FROM vocab_word").get() as { n: number })
      .n,
  );
}

export function findVocabWordRow(
  db: Database,
  wordId: number,
): VocabWordRow | null {
  const row = db
    .prepare(`SELECT ${COLUMNS} FROM vocab_word WHERE word_id = ?`)
    .get(wordId);
  return row === undefined ? null : toRow(row);
}

// 同じ語（大文字と小文字を区別しない）の番号。無ければ null。
export function findVocabWordIdByWord(
  db: Database,
  word: string,
  exceptId: number | null = null,
): number | null {
  const row = db
    .prepare(
      "SELECT word_id FROM vocab_word WHERE word = ? COLLATE NOCASE AND word_id <> ?",
    )
    .get(word, exceptId ?? 0);
  return row === undefined ? null : Number(row.word_id);
}

export function insertVocabWordRow(
  db: Database,
  values: Omit<VocabWordRow, "wordId">,
): number {
  return Number(
    db
      .prepare(
        `INSERT INTO vocab_word (word, meaning, example, state, first_date, last_date, streak, next_date, last_result, added_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        values.word,
        values.meaning,
        values.example,
        values.state,
        values.firstDate,
        values.lastDate,
        values.streak,
        values.nextDate,
        values.lastResult,
        values.addedBy,
      ).lastInsertRowid,
  );
}

export function updateVocabWordText(
  db: Database,
  wordId: number,
  values: { word: string; meaning: string; example: string },
): void {
  db.prepare(
    "UPDATE vocab_word SET word = ?, meaning = ?, example = ? WHERE word_id = ?",
  ).run(values.word, values.meaning, values.example, wordId);
}

export function updateVocabSchedule(
  db: Database,
  wordId: number,
  values: {
    state: string;
    lastDate: string;
    streak: number;
    nextDate: string;
    lastResult: string;
  },
): void {
  db.prepare(
    `UPDATE vocab_word SET state = ?, last_date = ?, streak = ?, next_date = ?, last_result = ?
      WHERE word_id = ?`,
  ).run(
    values.state,
    values.lastDate,
    values.streak,
    values.nextDate,
    values.lastResult,
    wordId,
  );
}

export function deleteVocabWordRow(db: Database, wordId: number): void {
  db.prepare("DELETE FROM vocab_answer WHERE word_id = ?").run(wordId);
  db.prepare("DELETE FROM vocab_word WHERE word_id = ?").run(wordId);
}

export function insertVocabAnswerRow(
  db: Database,
  values: {
    wordId: number;
    answeredAt: string;
    answeredOn: string;
    kind: "learned" | "answer" | "retry";
    grade: string | null;
    given: string;
  },
): void {
  db.prepare(
    `INSERT INTO vocab_answer (word_id, answered_at, answered_on, kind, grade, given)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    values.wordId,
    values.answeredAt,
    values.answeredOn,
    values.kind,
    values.grade,
    values.given,
  );
}

// その日のやり直しの残り: その日の最初の答えが × で、その日のやり直しでまだ ○ か △ になっていない語。
export function listRetryWordIds(db: Database, day: string): number[] {
  return db
    .prepare(
      `SELECT a.word_id FROM vocab_answer AS a
        WHERE a.answered_on = ? AND a.kind = 'answer' AND a.grade = 'x'
          AND NOT EXISTS (
            SELECT 1 FROM vocab_answer AS r
             WHERE r.word_id = a.word_id AND r.answered_on = a.answered_on
               AND r.kind = 'retry' AND r.grade IN ('o', 'd'))
        ORDER BY a.answer_id`,
    )
    .all(day)
    .map((row) => Number(row.word_id));
}

// 復習の期日の語の数（FN-020 のホームの English のカード）。
export function countDueVocab(db: Database, day: string): number {
  return Number(
    (
      db
        .prepare(
          "SELECT COUNT(*) AS n FROM vocab_word WHERE state = 'learning' AND next_date <= ?",
        )
        .get(day) as { n: number }
    ).n,
  );
}
