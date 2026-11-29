import type {
  VocabAnswerBody,
  VocabGrade,
  VocabReviewItem,
  VocabState,
  VocabStateView,
  VocabWord,
  VocabWordInput,
} from "../../contracts/vocab";
import { type Database, databasePath, openDatabase } from "../db/connection";
import { toDbError } from "../db/errors";
import { assertMigrationsApplied } from "../db/migrations";
import { inReadTransaction, inWriteTransaction } from "../db/transaction";
import {
  countDueVocab,
  countVocabWords,
  deleteVocabWordRow,
  findVocabWordIdByWord,
  findVocabWordRow,
  insertVocabAnswerRow,
  insertVocabWordRow,
  listRetryWordIds,
  listVocabWordRows,
  updateVocabSchedule,
  updateVocabWordText,
  type VocabWordRow,
} from "../repositories/vocab";
import type { Clock } from "../shared/clock";
import {
  addDays,
  daysBetween,
  formatDate,
  formatDateTime,
} from "../shared/datetime";
import { NexusError } from "../shared/errors";

// 単語帳（DD-01 M41。DD-02 FN-051〜FN-055。CR-034）。sharpen の単語帳（`apps/vocab/server.py`）の決まりを
// そのまま移し、台帳の正本を NEXUS の DB に置く（本人回答 2026-11-29。V1 の B）。AI は使わない。
// - 覚える: 未学習の語。learned で学習中にし、次回提示日を翌日にする。
// - 復習: 学習中で次回提示日が今日以前の語を、次回提示日の古い順（同じなら語の順）に出す。上限は無い。
//   × の語はその日の最後にもう一度出し、正解するまで繰り返す（記録は残すが、予定は最初の答えだけで動かす）。
// - 復習間隔: 連続正解 0→1日、1→3、2→7、3→16、4→35、5以上は前回の間隔×2.2（暦日、切り上げ）。
//   × は連続正解を 0 にして翌日。△ は連続正解を増やさず同じ間隔（`docs/英語レーン.md`「復習間隔」）。
// - 答えは1回ごとに `vocab_answer` に残す（観測を初日から取る。V9）。

export const INTERVAL: Readonly<Record<number, number>> = {
  0: 1,
  1: 3,
  2: 7,
  3: 16,
  4: 35,
};
const MARK: Record<VocabGrade, string> = { o: "○", d: "△", x: "×" };
// 台帳の表の見出し（sharpen `docs/英単語ログ.md` と同じ9列）。
export const LEDGER_HEADER =
  "| 語 | 意味 | 例 | 状態 | 初出日 | 最終提示日 | 連続正解 | 次回提示日 | 直近の結果 |";
const STATE_LABELS: Record<VocabState, string> = {
  unlearned: "未学習",
  learning: "学習中",
};

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// 例の句の英語側から語を伏せる。伏せられないとき（活用で形が変わる等）は日本語側だけを返す。
export function blankExample(word: string, example: string): string {
  const at = example.indexOf("→");
  if (at < 0) return "";
  const en = example.slice(0, at).trim();
  const ja = example.slice(at + 1).trim();
  const pattern = new RegExp(`\\b${escapeRegExp(word)}\\w*`, "gi");
  if (pattern.test(en)) {
    pattern.lastIndex = 0;
    return `${en.replace(pattern, "___")} → ${ja}`;
  }
  return ja;
}

// 新しい連続正解と、次に出すまでの日数。
export function nextInterval(
  row: Pick<VocabWordRow, "streak" | "lastDate" | "nextDate">,
  grade: VocabGrade,
): { streak: number; days: number } {
  let streak = row.streak;
  const span =
    row.lastDate !== null && row.nextDate !== null
      ? daysBetween(row.lastDate, row.nextDate)
      : null;
  const prev = span !== null && span > 0 ? span : INTERVAL[4];
  if (grade === "x") return { streak: 0, days: 1 };
  if (grade === "o") {
    streak += 1;
    return { streak, days: INTERVAL[streak] ?? Math.ceil(prev * 2.2) };
  }
  return { streak, days: INTERVAL[streak] ?? prev };
}

function monthDay(date: string): string {
  return date.slice(5);
}

function toWord(row: VocabWordRow): VocabWord {
  return {
    wordId: row.wordId,
    word: row.word,
    meaning: row.meaning,
    example: row.example,
    state: row.state as VocabState,
    firstDate: row.firstDate,
    lastDate: row.lastDate,
    streak: row.streak,
    nextDate: row.nextDate,
    lastResult: row.lastResult,
  };
}

function reviewItem(row: VocabWordRow, retry: boolean): VocabReviewItem {
  return {
    wordId: row.wordId,
    word: row.word,
    meaning: row.meaning,
    example: row.example,
    hint: blankExample(row.word, row.example),
    streak: row.streak,
    retry,
  };
}

export interface VocabImportResult {
  count: number;
}

export interface VocabService {
  state(): VocabStateView;
  list(): VocabWord[];
  // 本人が語を足す（V2）。同じ語があれば RULE_VIOLATION（MSG-062）。
  add(input: VocabWordInput): VocabWord;
  edit(wordId: number, input: VocabWordInput): VocabWord;
  remove(wordId: number): void;
  markLearned(wordId: number): VocabWord;
  answer(wordId: number, body: VocabAnswerBody): VocabWord;
  dueCount(): number;
  // sharpen（IF-016）。同じ語は足さずに `skipped` に入れる。
  addFromSender(items: VocabWordInput[]): {
    added: number;
    skipped: string[];
  };
  // 切り替えの日の取り込み（管理のコマンド）。単語帳が空でなければ断る。1件でも読めなければ1件も入れない。
  importLedger(markdown: string): VocabImportResult;
  // 台帳と同じ9列の表で書き出す（戻すとき用）。
  exportLedger(): string;
}

export function createVocab(deps: {
  db: Database;
  clock: Clock;
}): VocabService {
  const { db, clock } = deps;
  const today = () => formatDate(clock.now());
  const read = <T>(fn: () => T): T => {
    try {
      return inReadTransaction(db, fn);
    } catch (error) {
      throw toDbError(error);
    }
  };
  const write = <T>(fn: () => T): T => {
    try {
      return inWriteTransaction(db, fn);
    } catch (error) {
      throw toDbError(error);
    }
  };
  const mustFind = (wordId: number): VocabWordRow => {
    const row = findVocabWordRow(db, wordId);
    if (row === null) throw new NexusError("NOT_FOUND", "単語が無い");
    return row;
  };
  const assertUnique = (word: string, exceptId: number | null) => {
    if (findVocabWordIdByWord(db, word, exceptId) !== null) {
      throw new NexusError("RULE_VIOLATION", "同じ語がもうある", {
        msg: "MSG-062",
      });
    }
  };
  const clean = (input: VocabWordInput): VocabWordInput => ({
    word: input.word.trim(),
    meaning: input.meaning.trim(),
    example: input.example.trim(),
  });

  return {
    state() {
      return read(() => {
        const t = today();
        const rows = listVocabWordRows(db);
        const byId = new Map(rows.map((row) => [row.wordId, row]));
        const due = rows
          .filter(
            (row) =>
              row.state === "learning" &&
              row.nextDate !== null &&
              row.nextDate <= t,
          )
          .sort((a, b) =>
            a.nextDate === b.nextDate
              ? a.word.localeCompare(b.word)
              : (a.nextDate ?? "") < (b.nextDate ?? "")
                ? -1
                : 1,
          )
          .map((row) => reviewItem(row, false));
        const retries = listRetryWordIds(db, t)
          .map((id) => byId.get(id))
          .filter((row): row is VocabWordRow => row !== undefined)
          .map((row) => reviewItem(row, true));
        return {
          today: t,
          learn: rows
            .filter((row) => row.state === "unlearned")
            .map(({ wordId, word, meaning, example }) => ({
              wordId,
              word,
              meaning,
              example,
            })),
          due: [...due, ...retries],
        };
      });
    },

    list() {
      return read(() => listVocabWordRows(db).map(toWord));
    },

    add(input) {
      const values = clean(input);
      return write(() => {
        assertUnique(values.word, null);
        const wordId = insertVocabWordRow(db, {
          ...values,
          state: "unlearned",
          firstDate: today(),
          lastDate: null,
          streak: 0,
          nextDate: null,
          lastResult: "",
          addedBy: "owner",
        });
        return toWord(mustFind(wordId));
      });
    },

    edit(wordId, input) {
      const values = clean(input);
      return write(() => {
        mustFind(wordId);
        assertUnique(values.word, wordId);
        updateVocabWordText(db, wordId, values);
        return toWord(mustFind(wordId));
      });
    },

    remove(wordId) {
      write(() => {
        mustFind(wordId);
        deleteVocabWordRow(db, wordId);
      });
    },

    markLearned(wordId) {
      return write(() => {
        const row = mustFind(wordId);
        if (row.state !== "unlearned") {
          throw new NexusError("STATE_CONFLICT", "未学習でない", {
            msg: "MSG-063",
          });
        }
        const t = today();
        updateVocabSchedule(db, wordId, {
          state: "learning",
          lastDate: t,
          streak: 0,
          nextDate: addDays(t, 1),
          lastResult: `learned（${monthDay(t)}）`,
        });
        insertVocabAnswerRow(db, {
          wordId,
          answeredAt: formatDateTime(clock.now()),
          answeredOn: t,
          kind: "learned",
          grade: null,
          given: "",
        });
        return toWord(mustFind(wordId));
      });
    },

    answer(wordId, body) {
      return write(() => {
        const row = mustFind(wordId);
        const t = today();
        const given = body.answer.trim();
        if (body.retry) {
          // やり直し: 予定は動かさず、記録だけ残す。今日のやり直しの残りに無ければ断る。
          if (!listRetryWordIds(db, t).includes(wordId)) {
            throw new NexusError("STATE_CONFLICT", "やり直しの語でない", {
              msg: "MSG-063",
            });
          }
        } else {
          if (
            row.state !== "learning" ||
            row.nextDate === null ||
            row.nextDate > t
          ) {
            throw new NexusError("STATE_CONFLICT", "今日の復習でない", {
              msg: "MSG-063",
            });
          }
          const { streak, days } = nextInterval(row, body.grade);
          const wrote =
            body.grade !== "o" && given !== "" ? `・書いた: ${given}` : "";
          updateVocabSchedule(db, wordId, {
            state: "learning",
            lastDate: t,
            streak,
            nextDate: addDays(t, days),
            lastResult: `${MARK[body.grade]}（${monthDay(t)}${wrote}）`,
          });
        }
        insertVocabAnswerRow(db, {
          wordId,
          answeredAt: formatDateTime(clock.now()),
          answeredOn: t,
          kind: body.retry ? "retry" : "answer",
          grade: body.grade,
          given,
        });
        return toWord(mustFind(wordId));
      });
    },

    dueCount() {
      return read(() => countDueVocab(db, today()));
    },

    addFromSender(items) {
      return write(() => {
        let added = 0;
        const skipped: string[] = [];
        const t = today();
        for (const item of items.map(clean)) {
          if (findVocabWordIdByWord(db, item.word) !== null) {
            skipped.push(item.word);
            continue;
          }
          insertVocabWordRow(db, {
            ...item,
            state: "unlearned",
            firstDate: t,
            lastDate: null,
            streak: 0,
            nextDate: null,
            lastResult: "",
            addedBy: "sharpen",
          });
          added += 1;
        }
        return { added, skipped };
      });
    },

    importLedger(markdown) {
      const rows = parseLedger(markdown);
      return write(() => {
        if (countVocabWords(db) > 0) {
          throw new NexusError("RULE_VIOLATION", "単語帳が空でない");
        }
        for (const row of rows) {
          insertVocabWordRow(db, { ...row, addedBy: "import" });
        }
        return { count: rows.length };
      });
    },

    exportLedger() {
      return read(() =>
        [
          LEDGER_HEADER,
          "|---|---|---|---|---|---|---|---|---|",
          ...listVocabWordRows(db).map(
            (row) =>
              `| ${[
                row.word,
                row.meaning,
                row.example,
                STATE_LABELS[row.state as VocabState],
                row.firstDate,
                row.lastDate ?? "",
                String(row.streak),
                row.nextDate ?? "",
                row.lastResult,
              ].join(" | ")} |`,
          ),
        ].join("\n"),
      );
    },
  };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// 台帳の表を読む（sharpen `apps/vocab/server.py` の read_ledger と同じ読み方）。読めない行があれば理由を投げる。
export function parseLedger(
  markdown: string,
): Omit<VocabWordRow, "wordId" | "addedBy">[] {
  const lines = markdown.split("\n");
  const rows: Omit<VocabWordRow, "wordId" | "addedBy">[] = [];
  let inTable = false;
  lines.forEach((line, index) => {
    if (line.trim() === LEDGER_HEADER) {
      inTable = true;
      return;
    }
    if (!inTable || line.startsWith("|---")) return;
    if (!line.startsWith("|")) {
      inTable = false;
      return;
    }
    const fail = (why: string) => {
      throw new NexusError("INPUT_INVALID", `${index + 1} 行目: ${why}`);
    };
    const cells = line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim());
    if (cells.length !== 9) fail(`列の数が ${cells.length}（9 のはず）`);
    const [
      word,
      meaning,
      example,
      label,
      first,
      last,
      streakText,
      next,
      result,
    ] = cells;
    const state =
      label === "未学習" ? "unlearned" : label === "学習中" ? "learning" : null;
    if (state === null) fail(`状態が「${label}」`);
    if (word === "" || meaning === "") fail("語か意味が空");
    if (!DATE.test(first)) fail(`初出日が「${first}」`);
    if (last !== "" && !DATE.test(last)) fail(`最終提示日が「${last}」`);
    if (next !== "" && !DATE.test(next)) fail(`次回提示日が「${next}」`);
    if (state === "learning" && (last === "" || next === "")) {
      fail("学習中なのに最終提示日か次回提示日が空");
    }
    const streak = streakText === "" ? 0 : Number(streakText);
    if (!Number.isInteger(streak) || streak < 0) {
      fail(`連続正解が「${streakText}」`);
    }
    rows.push({
      word,
      meaning,
      example,
      state: state as VocabState,
      firstDate: first,
      lastDate: last === "" ? null : last,
      streak,
      nextDate: next === "" ? null : next,
      lastResult: result,
    });
  });
  if (rows.length === 0) {
    throw new NexusError("INPUT_INVALID", "台帳に語の表が無い");
  }
  const seen = new Set<string>();
  for (const row of rows) {
    const key = row.word.toLowerCase();
    if (seen.has(key)) {
      throw new NexusError("INPUT_INVALID", `同じ語が2回ある: ${row.word}`);
    }
    seen.add(key);
  }
  return rows;
}

// 管理のコマンド（M30）が使う単語帳。NEXUS_DATA_DIR の DB を開き、マイグレーションの番号を確かめる。
export function openVocab(deps: {
  dataDir: string;
  clock: Clock;
}): VocabService & { close(): void } {
  const db = openDatabase(databasePath(deps.dataDir));
  try {
    assertMigrationsApplied(db);
  } catch (error) {
    db.close();
    throw toDbError(error);
  }
  return { ...createVocab({ db, clock: deps.clock }), close: () => db.close() };
}
