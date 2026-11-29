import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runVocabCommand } from "../src/cli/vocab";
import { createDeviceApiContext } from "../src/app/api/_entry/device-api";
import {
  addVocabWord,
  addVocabWordsFromSender,
  answerVocab,
  listVocabWordsForSender,
} from "../src/app/api/_entry/vocab";
import { createDeviceKeyVerifier } from "../src/server/auth/device-key";
import { createSenderKeys } from "../src/server/auth/sender-key";
import { type Database, openDatabase } from "../src/server/db/connection";
import { createHomeView } from "../src/server/home";
import { createFakeClock } from "../src/server/shared/clock";
import { createLogger } from "../src/server/shared/logger";
import { formatMessage } from "../src/server/shared/messages";
import { createSecret, hashSecret } from "../src/server/shared/secret";
import {
  blankExample,
  createVocab,
  nextInterval,
  type VocabService,
} from "../src/server/vocab";
import { NOW, migrate } from "./fixtures/news";

// 19-vocab の実装単位1: 単語帳の業務（M41）、端末の API と sharpen の API（IF-016）、管理のコマンド
// `vocab import|export`（M30）、ホームの数（FN-020）。CR-034。受け入れ基準は DD-10 TC182〜TC186。
// NOW は 2026-12-01（日本時間）。

const ORIGIN = "http://localhost:48401";
const SENDER = "http://127.0.0.1:48400";

let dir: string;
let db: Database;
let K1: string;
let KS: string;
let KB: string;
let vocab: VocabService;
const clock = createFakeClock(NOW);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nexus-vocab-"));
  clock.set(NOW);
  db = openDatabase(join(dir, "nexus.db"));
  migrate(db);
  const keys = createSenderKeys({ db, clock });
  KS = keys.issue("sharpen").key;
  KB = keys.issue("brain-harness").key;
  K1 = createSecret();
  db.prepare(
    "INSERT INTO device (device_name, device_key_hash, registered_at, last_used_at) VALUES ('ipad', ?, ?, ?)",
  ).run(hashSecret(K1), "2026-11-20T09:00:00.000+09:00", NOW);
  vocab = createVocab({ db, clock });
});

afterEach(() => {
  if (db.isOpen) db.close();
  rmSync(dir, { recursive: true, force: true });
});

const LEDGER = `---
status: 稼働中
---

# 英単語ログ

| 語 | 意味 | 例 | 状態 | 初出日 | 最終提示日 | 連続正解 | 次回提示日 | 直近の結果 |
|---|---|---|---|---|---|---|---|---|
| deprecate | 非推奨にする | deprecate the old API → 古い API を非推奨にする | 学習中 | 2026-09-23 | 2026-11-30 | 0 | 2026-12-01 | ×（11-30・書いた: de） |
| invoice | 請求書 | send an invoice → 請求書を送る | 学習中 | 2026-09-23 | 2026-10-21 | 4 | 2026-11-25 | ○（10-21） |
| latency | 応答までの遅れ | high latency → 応答が遅い | 学習中 | 2026-09-23 | 2026-11-26 | 1 | 2026-11-29 | ○（11-26） |
| runbook | 手順書 | update the runbook → 手順書を直す | 学習中 | 2026-09-23 | 2026-11-30 | 2 | 2026-12-07 | ○（11-30） |
| borrow | ［日常］借りる | borrow a pen → ペンを借りる | 未学習 | 2026-11-29 |  | 0 |  | 未学習 |

表の後の文。
`;

function idOf(word: string): number {
  const found = vocab.list().find((w) => w.word === word);
  if (found === undefined) throw new Error(word);
  return found.wordId;
}

const logger = () =>
  createLogger({ process: "web", clock, dir: join(dir, "logs") });

function deviceContext() {
  return {
    deviceApi: createDeviceApiContext({
      clock,
      logger: logger(),
      origin: ORIGIN,
      deviceKeys: createDeviceKeyVerifier({ db, clock }),
    }),
    vocab,
  };
}

function deviceRequest(path: string, body: unknown) {
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: {
      cookie: `nexus_device=${K1}`,
      origin: ORIGIN,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

const senderContext = () => ({
  logger: logger(),
  senderKeys: createSenderKeys({ db, clock }),
  vocab,
});

function senderRequest(method: string, key: string, body?: unknown) {
  return new Request(`${SENDER}/api/vocab/words`, {
    method,
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("TC182 覚えると復習と間隔（FN-051〜FN-053。sharpen の単語帳と同じ決まり）", () => {
  it("取り込んだ台帳から、未学習と、期日の古い順の復習を出す。伏せたヒントも作る", () => {
    vocab.importLedger(LEDGER);
    const state = vocab.state();
    expect(state.today).toBe("2026-12-01");
    expect(state.learn.map((w) => w.word)).toEqual(["borrow"]);
    expect(state.due.map((w) => [w.word, w.retry])).toEqual([
      ["invoice", false],
      ["latency", false],
      ["deprecate", false],
    ]);
    expect(state.due[0].hint).toBe("send an ___ → 請求書を送る");
    expect(blankExample("borrow", "borrowed it → 借りた")).toBe(
      "___ it → 借りた",
    );
    expect(blankExample("go", "went home → 帰った")).toBe("帰った");
  });

  it("間隔の表: ○ で連続正解を足し、5以上は前回×2.2。△ は据え置き、× は 0 で翌日", () => {
    const at = (streak: number, last: string, next: string) => ({
      streak,
      lastDate: last,
      nextDate: next,
    });
    expect(nextInterval(at(0, "2026-11-30", "2026-12-01"), "o")).toEqual({
      streak: 1,
      days: 3,
    });
    expect(nextInterval(at(3, "2026-11-01", "2026-11-17"), "o")).toEqual({
      streak: 4,
      days: 35,
    });
    expect(nextInterval(at(4, "2026-10-21", "2026-11-25"), "o")).toEqual({
      streak: 5,
      days: 77,
    });
    expect(nextInterval(at(2, "2026-11-24", "2026-12-01"), "d")).toEqual({
      streak: 2,
      days: 7,
    });
    expect(nextInterval(at(4, "2026-10-21", "2026-11-25"), "x")).toEqual({
      streak: 0,
      days: 1,
    });
  });

  it("learned は翌日に復習へ入れる。答えは予定を進め、× はその日のやり直しに出し、正解したら外す。答えは1回ずつ残る", () => {
    vocab.importLedger(LEDGER);
    expect(vocab.markLearned(idOf("borrow"))).toMatchObject({
      state: "learning",
      lastDate: "2026-12-01",
      nextDate: "2026-12-02",
      lastResult: "learned（12-01）",
    });
    expect(() => vocab.markLearned(idOf("borrow"))).toThrow();
    expect(
      vocab.answer(idOf("invoice"), {
        grade: "o",
        answer: "invoice",
        retry: false,
      }),
    ).toMatchObject({
      streak: 5,
      nextDate: "2027-02-16",
      lastResult: "○（12-01）",
    });
    expect(
      vocab.answer(idOf("latency"), {
        grade: "x",
        answer: "latensy x",
        retry: false,
      }),
    ).toMatchObject({
      streak: 0,
      nextDate: "2026-12-02",
      lastResult: "×（12-01・書いた: latensy x）",
    });
    // 今日の復習でない語は断る（二重の送信）。
    expect(() =>
      vocab.answer(idOf("latency"), { grade: "o", answer: "", retry: false }),
    ).toThrow();
    expect(() =>
      vocab.answer(idOf("runbook"), { grade: "o", answer: "", retry: false }),
    ).toThrow();
    expect(vocab.state().due.map((w) => [w.word, w.retry])).toEqual([
      ["deprecate", false],
      ["latency", true],
    ]);
    // やり直しの × は残し、△ で外す。予定は動かない。
    vocab.answer(idOf("latency"), { grade: "x", answer: "x", retry: true });
    vocab.answer(idOf("latency"), {
      grade: "d",
      answer: "latancy",
      retry: true,
    });
    expect(vocab.state().due.map((w) => w.word)).toEqual(["deprecate"]);
    expect(vocab.list().find((w) => w.word === "latency")?.nextDate).toBe(
      "2026-12-02",
    );
    expect(() =>
      vocab.answer(idOf("latency"), { grade: "o", answer: "", retry: true }),
    ).toThrow();
    expect(
      db
        .prepare("SELECT kind, grade FROM vocab_answer ORDER BY answer_id")
        .all(),
    ).toEqual([
      { kind: "learned", grade: null },
      { kind: "answer", grade: "o" },
      { kind: "answer", grade: "x" },
      { kind: "retry", grade: "x" },
      { kind: "retry", grade: "d" },
    ]);
    // 翌日はやり直しが消え、× の語が復習に出る。
    clock.set("2026-12-02T08:00:00.000+09:00");
    expect(vocab.state().due.map((w) => w.word)).toEqual([
      "deprecate",
      "borrow",
      "latency",
    ]);
  });
});

describe("TC183 語を足す・直す・消す（FN-054。V2 の答え）", () => {
  it("足すと未学習に入り、同じ語（大文字小文字を問わない）は断る。直す、消す（答えも消える）", async () => {
    const added = vocab.add({
      word: "triage",
      meaning: "振り分け",
      example: "",
    });
    expect(added).toMatchObject({
      state: "unlearned",
      firstDate: "2026-12-01",
    });
    const dup = await addVocabWord(deviceContext())(
      deviceRequest("/api/app/vocab/words", {
        word: "Triage",
        meaning: "x",
        example: "",
      }),
    );
    expect(dup.status).toBe(409);
    expect(await dup.json()).toMatchObject({
      error: {
        code: "duplicate",
        message: formatMessage("MSG-062", { 語: "Triage" }),
      },
    });
    const bad = await addVocabWord(deviceContext())(
      deviceRequest("/api/app/vocab/words", {
        word: "a|b",
        meaning: "x",
        example: "",
      }),
    );
    expect(bad.status).toBe(400);
    expect(
      vocab.edit(added.wordId, {
        word: "triage",
        meaning: "仕分け",
        example: "triage bugs → 仕分ける",
      }),
    ).toMatchObject({ meaning: "仕分け" });
    vocab.markLearned(added.wordId);
    vocab.remove(added.wordId);
    expect(vocab.list()).toEqual([]);
    expect(db.prepare("SELECT COUNT(*) AS n FROM vocab_answer").get()).toEqual({
      n: 0,
    });
  });

  it("答えの API は今日の復習でない語を 409 state_conflict で断る", async () => {
    vocab.importLedger(LEDGER);
    const response = await answerVocab(deviceContext())(
      deviceRequest(`/api/app/vocab/words/${idOf("runbook")}/answers`, {
        grade: "o",
        answer: "runbook",
        retry: false,
      }),
      { params: Promise.resolve({ wordId: String(idOf("runbook")) }) },
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: { code: "state_conflict", messageId: "MSG-063" },
    });
  });
});

describe("TC184 sharpen が語を読み、未学習を足す（IF-016。FN-055。V5 の答え）", () => {
  it("sharpen の鍵で全部の語を読み、足す。同じ語は足さずに skipped に返す。別の鍵は断る", async () => {
    vocab.importLedger(LEDGER);
    const list = await listVocabWordsForSender(senderContext())(
      senderRequest("GET", KS),
    );
    const items = ((await list.json()) as { items: unknown[] }).items;
    expect(items).toHaveLength(5);
    expect(items[4]).toEqual({
      word: "borrow",
      meaning: "［日常］借りる",
      example: "borrow a pen → ペンを借りる",
      state: "unlearned",
    });
    const add = await addVocabWordsFromSender(senderContext())(
      senderRequest("POST", KS, {
        items: [
          {
            word: "stale",
            meaning: "古くなった",
            example: "stale cache → 古いキャッシュ",
          },
          { word: "Invoice", meaning: "請求書", example: "" },
        ],
      }),
    );
    expect(await add.json()).toEqual({ added: 1, skipped: ["Invoice"] });
    expect(vocab.list().at(-1)).toMatchObject({
      word: "stale",
      state: "unlearned",
    });
    expect(
      (await listVocabWordsForSender(senderContext())(senderRequest("GET", KB)))
        .status,
    ).toBe(401);
    expect(
      (
        await addVocabWordsFromSender(senderContext())(
          senderRequest("POST", KS, { items: [] }),
        )
      ).status,
    ).toBe(400);
  });
});

describe("TC185 切り替えの日の取り込みと書き出し（管理のコマンド vocab。FN-056。V4 の答え）", () => {
  function run(args: string[], files: Record<string, string> = {}) {
    const out: string[] = [];
    const err: string[] = [];
    const code = runVocabCommand(args, {
      vocab,
      output: { out: (line) => out.push(line), err: (line) => err.push(line) },
      readFile: (path) => {
        if (!(path in files)) throw new Error("無いファイル");
        return files[path];
      },
    });
    return { code, out, err };
  }

  it("台帳を取り込み、同じ9列の表で書き出す。書き出した表はもう一度取り込める", () => {
    expect(run(["import", "ledger.md"], { "ledger.md": LEDGER })).toEqual({
      code: 0,
      out: [formatMessage("MSG-067", { 件数: 5 })],
      err: [],
    });
    const exported = run(["export"]).out.join("\n");
    expect(exported.split("\n")[2]).toBe(
      "| deprecate | 非推奨にする | deprecate the old API → 古い API を非推奨にする | 学習中 | 2026-09-23 | 2026-11-30 | 0 | 2026-12-01 | ×（11-30・書いた: de） |",
    );
    expect(exported.split("\n")[6]).toBe(
      "| borrow | ［日常］借りる | borrow a pen → ペンを借りる | 未学習 | 2026-11-29 |  | 0 |  | 未学習 |",
    );
    db.prepare("DELETE FROM vocab_word").run();
    expect(run(["import", "out.md"], { "out.md": exported }).code).toBe(0);
    expect(vocab.list()).toHaveLength(5);
  });

  it("単語帳が空でないとき、列の数が違う行、学習中なのに日付が空の行、読めないファイルは断り、1件も入れない", () => {
    vocab.add({ word: "x", meaning: "y", example: "" });
    expect(run(["import", "l.md"], { "l.md": LEDGER })).toMatchObject({
      code: 1,
      err: [formatMessage("MSG-068", { 理由: "単語帳が空でない" })],
    });
    db.prepare("DELETE FROM vocab_word").run();
    const broken = LEDGER.replace("| 請求書 |", "| 請求書 | 余分 |");
    expect(run(["import", "l.md"], { "l.md": broken }).code).toBe(1);
    const noDate = LEDGER.replace(
      "| 2026-11-26 | 1 | 2026-11-29 |",
      "|  | 1 |  |",
    );
    expect(run(["import", "l.md"], { "l.md": noDate }).err[0]).toContain(
      "学習中なのに",
    );
    expect(run(["import", "none.md"]).code).toBe(1);
    expect(vocab.list()).toEqual([]);
    expect(run(["oops"]).code).toBe(1);
  });
});

describe("TC186 ホームの English のカードの復習の数（FN-020。V3 の答え）", () => {
  it("学習中で期日が今日以前の語の数を返す", () => {
    vocab.importLedger(LEDGER);
    expect(createHomeView({ db, clock }).getHome().vocabDueCount).toBe(3);
  });
});
