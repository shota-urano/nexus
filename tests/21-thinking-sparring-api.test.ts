import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDeviceApiContext } from "../src/app/api/_entry/device-api";
import {
  getThinkingRecordForSender,
  listThinking,
  openThinking,
  postThinkingTimer,
  postThinkingTopic,
  postThinkingTurn,
  putThinkingAnswer,
  putThinkingWeakness,
  retryThinkingRun,
} from "../src/app/api/_entry/thinking";
import { THINKING_NUDGE_TEXT } from "../src/contracts/thinking";
import { createFakeAi, type FakeScriptSource } from "../src/runner/ai-provider";
import { createAiRunner } from "../src/runner/ai-runner";
import { createPurposes } from "../src/runner/purposes";
import { createAiQueue } from "../src/server/ai-jobs";
import { createDeviceKeyVerifier } from "../src/server/auth/device-key";
import { createSenderKeys } from "../src/server/auth/sender-key";
import { type Database, openDatabase } from "../src/server/db/connection";
import {
  MIGRATIONS_DIR,
  applyMigrations,
  readMigrations,
} from "../src/server/db/migrations";
import { createHomeView } from "../src/server/home";
import { capAiTurn } from "../src/server/thinking";
import { createFakeClock } from "../src/server/shared/clock";
import { formatDateTime } from "../src/server/shared/datetime";
import { createLogger } from "../src/server/shared/logger";
import { createSecret, hashSecret } from "../src/server/shared/secret";
import { createThinking, previousScoreLineOf } from "../src/server/thinking";
import { NOW, migrate } from "./fixtures/news";

// CR-046（教養×Thinking 統合設計 3・9 節）: 思考トレの壁打ちの回。
// お題の新しい欄（sparringRoleMd、essenceMd、previousScoreMd、新しい種目）、壁打ちの発言と AI の応答、
// 時計（開いた時刻から数え、中断と10分の無入力を除く。16分で「そろそろ v2」、30分で AI が止まる）、
// v2 の後の今日の本質と弱点1行の案、IF-020 の発言と時刻、土日、今までのお題の後方互換、マイグレーション 0015。
// NOW は 2026-12-01（火）08:00。

const ORIGIN = "http://localhost:48401";
const SENDER = "http://127.0.0.1:48400";
const TODAY = "2026-12-01";

let dir: string;
let db: Database;
let K1: string;
let KS: string;
const clock = createFakeClock(NOW);

// NOW から `minutes` 分後。
const at = (minutes: number) =>
  formatDateTime(new Date(Date.parse(NOW) + minutes * 60 * 1000));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nexus-sparring-"));
  clock.set(NOW);
  db = openDatabase(join(dir, "nexus.db"));
  migrate(db);
  KS = createSenderKeys({ db, clock }).issue("sharpen").key;
  K1 = createSecret();
  db.prepare(
    "INSERT INTO device (device_name, device_key_hash, registered_at, last_used_at) VALUES ('ipad', ?, ?, ?)",
  ).run(hashSecret(K1), "2026-11-20T09:00:00.000+09:00", NOW);
});

afterEach(() => {
  if (db.isOpen) db.close();
  rmSync(dir, { recursive: true, force: true });
});

const logger = () =>
  createLogger({ process: "web", clock, dir: join(dir, "logs") });
const thinking = () => createThinking({ db, clock });
const deviceContext = () => ({
  deviceApi: createDeviceApiContext({
    clock,
    logger: logger(),
    origin: ORIGIN,
    deviceKeys: createDeviceKeyVerifier({ db, clock }),
  }),
  thinking: thinking(),
});

const ESSENCE = "## 今日の本質\n\n思い出しやすいものを多いと見積もる。";
const PREVIOUS = "**昨日 70%。今日も同じ考え方を別の場面で**\n\nA 半分: …";

function sparringTopic(date = TODAY, extra: Record<string, unknown> = {}) {
  return {
    date,
    kind: "purpose",
    theme: "目的を言葉にする",
    topicMd: "この試みで本当に欲しいものは何か",
    answerFormatMd: "欲しいもの / 成功の線 / やめる線 / 確信度",
    evidenceMd: "証拠: 3か月の数",
    sparringRoleMd: "あなたは壁打ち役。主の原則 U2-1 の中身: 思い出しやすさ。",
    essenceMd: ESSENCE,
    previousScoreMd: PREVIOUS,
    weaknessLogMd: "- 12-10 分母を見ない",
    ...extra,
  };
}

async function sendTopic(body: unknown) {
  const response = await postThinkingTopic({
    logger: logger(),
    senderKeys: createSenderKeys({ db, clock }),
    thinking: thinking(),
  })(
    new Request(`${SENDER}/api/thinking/topics`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${KS}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    }),
  );
  return {
    status: response.status,
    json: (await response.json()) as Record<string, unknown>,
  };
}

async function record(date: string) {
  const response = await getThinkingRecordForSender({
    logger: logger(),
    senderKeys: createSenderKeys({ db, clock }),
    thinking: thinking(),
  })(
    new Request(`${SENDER}/api/thinking/records/${date}`, {
      headers: { authorization: `Bearer ${KS}` },
    }),
    { params: Promise.resolve({ date }) },
  );
  return (await response.json()) as Record<string, unknown>;
}

function device(method: string, path: string, body?: unknown) {
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers: {
      cookie: `nexus_device=${K1}`,
      "content-type": "application/json",
      origin: ORIGIN,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

type Json = Record<string, unknown>;
async function result(response: Response) {
  return { status: response.status, json: (await response.json()) as Json };
}
const params = (date: string) => ({ params: Promise.resolve({ date }) });

const open = async (date: string) =>
  result(
    await openThinking(deviceContext())(
      device("POST", `/api/app/thinking/${date}/opened`),
      params(date),
    ),
  );
const answer = async (date: string, step: string, body: unknown) =>
  result(
    await putThinkingAnswer(deviceContext())(
      device("PUT", `/api/app/thinking/${date}/answers/${step}`, body),
      { params: Promise.resolve({ date, step }) },
    ),
  );
const turn = async (date: string, text: string) =>
  result(
    await postThinkingTurn(deviceContext())(
      device("POST", `/api/app/thinking/${date}/turns`, { text }),
      params(date),
    ),
  );
const timer = async (date: string, action: string) =>
  result(
    await postThinkingTimer(deviceContext())(
      device("POST", `/api/app/thinking/${date}/timer`, { action }),
      params(date),
    ),
  );
const weakness = async (date: string, text: string) =>
  result(
    await putThinkingWeakness(deviceContext())(
      device("PUT", `/api/app/thinking/${date}/weakness`, { text }),
      params(date),
    ),
  );
const retry = async (date: string, step: string) =>
  result(
    await retryThinkingRun(deviceContext())(
      device("POST", `/api/app/thinking/${date}/retry`, { step }),
      params(date),
    ),
  );

function runner(source: FakeScriptSource) {
  const fake = createFakeAi(source, { dataDir: dir, brainHarnessDir: null });
  const purposes = createPurposes({
    db,
    provider: fake.provider,
    clock,
    logger: createLogger({ process: "runner", clock, dir: join(dir, "logs") }),
  });
  const aiRunner = createAiRunner({
    queue: createAiQueue(db, clock),
    execute: purposes.execute,
    logger: createLogger({ process: "runner", clock, dir: join(dir, "logs") }),
  });
  return { fake, aiRunner };
}

async function runAi(result: string) {
  const { fake, aiRunner } = runner({ steps: [{ result }] });
  await aiRunner.runOnce();
  return fake.calls[0];
}

const turns = (json: Json) =>
  json.turns as {
    seq: number;
    speaker: string;
    text: string;
    at: string | null;
    state: string | null;
  }[];
const timerOf = (json: Json) =>
  json.timer as {
    state: string;
    countedSeconds: number;
    sparringSeconds: number;
  };

describe("TC230 壁打ちの回のお題の受け取り（IF-019 の新しい欄。CR-046）", () => {
  it("壁打ち役の指示があれば反論役と評価役は要らず、無ければ両方が要る。新しい種目と土日のお題を受け取る", async () => {
    expect((await sendTopic(sparringTopic())).status).toBe(200);
    for (const kind of ["purpose", "linkage", "mechanism", "taste"]) {
      expect(
        (await sendTopic(sparringTopic("2026-12-02", { kind }))).status,
      ).toBe(200);
    }
    const classicMissing = await sendTopic({
      ...sparringTopic("2026-12-03"),
      sparringRoleMd: undefined,
      adversaryRoleMd: "反論役",
    });
    expect(classicMissing.status).toBe(400);
    expect(
      (classicMissing.json.error as { message: string }).message,
    ).toContain("judgeRoleMd");
    // 土曜（12-05）のお題も受け取り、お休みの日にしない。
    expect((await sendTopic(sparringTopic("2026-12-05"))).status).toBe(200);
    clock.set("2026-12-05T08:00:00.000+09:00");
    const list = (await (
      await listThinking(deviceContext())(device("GET", "/api/app/thinking"))
    ).json()) as { isRestDay: boolean; items: { date: string }[] };
    expect(list.isRestDay).toBe(false);
    expect(list.items[0].date).toBe("2026-12-05");
    const home = createHomeView({ db, clock }).getHome().thinking;
    expect(home).toEqual({
      isRestDay: false,
      today: {
        date: "2026-12-05",
        kind: "purpose",
        status: "not_started",
        previousScoreLine: "昨日 70%。今日も同じ考え方を別の場面で",
      },
      carryoverCount: 2,
    });
  });

  it("前の日の採点の1行目は、行頭の Markdown の印と強調を外した最初の空でない行", () => {
    expect(previousScoreLineOf(null)).toBeNull();
    expect(previousScoreLineOf("\n# 昨日 **85%**\n理由")).toBe("昨日 85%");
    expect(previousScoreLineOf("- 昨日 60%")).toBe("昨日 60%");
  });
});

describe("TC231 壁打ちの1回分の流れ（統合設計 1・3 節。CR-046）", () => {
  it("v1 → AI の最初の反論 → 何往復でも → 無入力と中断を除いて数える → 16分で「そろそろ v2」→ 30分で AI が止まる → v2 → 本質と弱点1行の案 → 完了 → IF-020", async () => {
    await sendTopic(sparringTopic());
    const opened = await open(TODAY);
    expect(opened.json).toMatchObject({
      mode: "sparring",
      status: "not_started",
      essenceMd: null,
      previousScoreMd: PREVIOUS,
      turns: [],
      timer: { state: "running", countedSeconds: 0, sparringSeconds: 0 },
    });

    // 3分: v1。AI の最初の1手が待ちに入る。
    clock.set(at(3));
    const v1 = await answer(TODAY, "v1", { text: "やめる", confidence: 70 });
    expect(v1.json).toMatchObject({
      status: "sparring",
      evidenceMd: "証拠: 3か月の数",
      essenceMd: null,
      adversary: { state: null },
      evaluation: { state: null },
    });
    expect(turns(v1.json)).toEqual([
      { seq: 1, speaker: "ai", text: "", at: null, state: "queued" },
    ]);
    expect(timerOf(v1.json)).toMatchObject({
      countedSeconds: 180,
      sparringSeconds: 0,
    });
    // AI の発言を待つ間は、本人は発言できない。
    expect((await turn(TODAY, "早い")).status).toBe(409);

    // AI の最初の発言（400字で切る。文の終わりが無ければ400字ちょうど）。ツール無しと opus、壁打ち役の指示と決まりの文を渡す。
    const first = await runAi("反".repeat(500));
    expect(first.purpose).toBe("sparring");
    expect(first.args[first.args.indexOf("--model") + 1]).toBe("opus");
    expect(first.args[first.args.indexOf("--tools") + 1]).toBe("");
    for (const part of [
      "あなたは壁打ち役。主の原則 U2-1",
      "1回の発言は400字まで",
      "お題の結論",
      "同じ問い",
      "やめる",
      "証拠: 3か月の数",
      "（まだ発言は無い）",
    ]) {
      expect(first.stdin).toContain(part);
    }
    expect(first.stdin).not.toContain(ESSENCE);
    expect(first.stdin).not.toContain("分母を見ない");
    const afterFirst = thinking().get(TODAY);
    expect(afterFirst.turns[0]).toMatchObject({
      speaker: "ai",
      text: "反".repeat(400),
      at: at(3),
      state: "done",
    });

    // 5分: 本人の発言 → AI の次の発言。記録は「AI（3分）」「本人（5分）」の形で渡す。
    clock.set(at(5));
    const posted = await turn(TODAY, " 相談が来ているのはそう ");
    expect(turns(posted.json).map((t) => [t.seq, t.speaker, t.state])).toEqual([
      [1, "ai", "done"],
      [2, "self", null],
      [3, "ai", "queued"],
    ]);
    expect(turns(posted.json)[1]).toMatchObject({
      text: "相談が来ているのはそう",
      at: at(5),
    });
    const second = await runAi("どの数から言えますか");
    expect(second.stdin).toContain("AI（3分）: " + "反".repeat(400));
    expect(second.stdin).toContain("本人（5分）: 相談が来ているのはそう");

    // 20分: 最後の入力（5分の AI の発言）から15分たったので、5〜20分は止まっていたとみなす。
    clock.set(at(20));
    expect(timerOf(thinking().get(TODAY))).toMatchObject({
      state: "idle",
      countedSeconds: 300,
    });
    const afterIdle = await turn(TODAY, "表を見直した");
    expect(timerOf(afterIdle.json)).toMatchObject({
      state: "running",
      countedSeconds: 300,
      sparringSeconds: 120,
    });
    await runAi("今は何%ですか");

    // 21分に中断、40分に再開。止まっていた間は数えない。中断中の AI の発言は再開にしない。
    clock.set(at(21));
    const paused = await timer(TODAY, "pause");
    expect(timerOf(paused.json)).toMatchObject({
      state: "paused",
      countedSeconds: 360,
    });
    clock.set(at(30));
    expect(timerOf(thinking().get(TODAY))).toMatchObject({
      state: "paused",
      countedSeconds: 360,
    });
    clock.set(at(40));
    const resumed = await timer(TODAY, "resume");
    expect(timerOf(resumed.json)).toMatchObject({
      state: "running",
      countedSeconds: 360,
    });

    // 49分: 入力中の知らせで無入力の判定を延ばす（数えた分は 15分）。
    clock.set(at(49));
    expect(timerOf((await timer(TODAY, "activity")).json)).toMatchObject({
      state: "running",
      countedSeconds: 900,
    });
    // 51分（数えた分 17分）: 16分を過ぎた最初の AI の発言の最後に「そろそろ答えを直す時間です。…」を添える。
    // AI には、添え書きが付くので同じ意味の促しを書かないよう経過で知らせる（CR-047）。
    clock.set(at(51));
    await turn(TODAY, "40%");
    const nudged = await runAi("今日の中身をまとめると、こうです。");
    expect(nudged.stdin).toContain("お題を開いてから 17分");
    expect(nudged.stdin).toContain("1回だけ添えます");
    const last = thinking().get(TODAY).turns.at(-1);
    expect(last?.text).toBe(
      `今日の中身をまとめると、こうです。\n\n${THINKING_NUDGE_TEXT}`,
    );
    // 52分: 次の AI の発言には添えない（添え書きは1回だけ。CR-047）。
    clock.set(at(52));
    await turn(TODAY, "質問です");
    const after = await runAi("質問に答えます。");
    expect(after.stdin).toContain("もう添えました");
    expect(thinking().get(TODAY).turns.at(-1)?.text).toBe("質問に答えます。");

    // 65分（数えた分 31分）: 30分を過ぎたので、本人の発言を断る（AI は発言しない）。
    clock.set(at(59));
    await timer(TODAY, "activity");
    clock.set(at(65));
    await timer(TODAY, "activity");
    const late = await turn(TODAY, "もう一言");
    expect(late.status).toBe(409);
    expect(thinking().get(TODAY).turns).toHaveLength(9);

    // 66分: v2。時計が止まり、今日の本質が開き、AI のまとめ（会話の最後の発言。CR-048）と弱点1行の案が待ちに入る。
    clock.set(at(66));
    const v2 = await answer(TODAY, "v2", { text: "続ける", confidence: 60 });
    expect(v2.json).toMatchObject({
      status: "awaiting_weakness",
      essenceMd: ESSENCE,
      weaknessAi: { state: "queued", doneAt: null },
      timer: { state: "stopped", countedSeconds: 1920, sparringSeconds: 1740 },
    });
    expect(turns(v2.json).at(-1)).toEqual({
      seq: 10,
      speaker: "ai",
      text: "",
      at: null,
      state: "queued",
      summary: true,
    });
    expect((await turn(TODAY, "v2 の後")).status).toBe(409);
    expect((await timer(TODAY, "pause")).status).toBe(409);
    // まとめ: 30分を過ぎていても書く。まとめの決まりと材料（v2・今日の本質）を渡し、400字でなく2,400字で切り、添え書きを付けない。
    const closing = runner([
      { steps: [{ result: "今日のまとめです。" + "あ".repeat(500) + "。" }] },
      { steps: [{ result: "前置き\n弱点: 印象で数を見積もり、分母を見ない" }] },
    ]);
    await closing.aiRunner.runOnce();
    await closing.aiRunner.runOnce();
    const [summary, draft] = closing.fake.calls;
    expect(summary.purpose).toBe("sparring");
    for (const part of [
      "これが会話の最後のあなたの発言です",
      "問いを置かないでください",
      "2400字まで",
      ESSENCE,
      "直した答え（確信度 60%）:\n続ける",
      "本人（17分）: 40%",
    ]) {
      expect(summary.stdin).toContain(part);
    }
    const summarized = thinking().get(TODAY).turns.at(-1);
    expect(summarized).toMatchObject({
      seq: 10,
      speaker: "ai",
      at: at(66),
      state: "done",
      summary: true,
    });
    expect(summarized?.text).toBe(
      "今日のまとめです。" + "あ".repeat(500) + "。",
    );
    expect(thinking().get(TODAY).timer).toMatchObject({ state: "stopped" });
    expect(draft.purpose).toBe("weakness");
    for (const part of [
      ESSENCE,
      "続ける",
      "本人（17分）: 40%",
      "分母を見ない",
    ]) {
      expect(draft.stdin).toContain(part);
    }
    // 弱点1行の案には、AI のまとめを壁打ちの記録として渡さない。
    expect(draft.stdin).not.toContain("あああ");
    const drafted = thinking().get(TODAY);
    expect(drafted.weaknessDraft).toBe("印象で数を見積もり、分母を見ない");
    expect(drafted.weaknessAi).toEqual({ state: "done", doneAt: at(66) });

    clock.set(at(70));
    const done = await weakness(TODAY, "印象で数を見積もる");
    expect(done.json).toMatchObject({ status: "done", durationMinutes: 70 });

    // IF-020: 全発言と時刻、中断、数えた秒。
    const sent = await record(TODAY);
    expect(sent).toMatchObject({
      mode: "sparring",
      status: "done",
      v1: "やめる",
      v2: "続ける",
      adversaryMd: null,
      evaluationMd: null,
      weakness: "印象で数を見積もる",
      countedSeconds: 1920,
      sparringSeconds: 1740,
      durationMinutes: 70,
      pauses: [
        { reason: "idle", pausedAt: at(5), resumedAt: at(20) },
        { reason: "manual", pausedAt: at(21), resumedAt: at(40) },
      ],
    });
    expect(
      (sent.turns as { seq: number; speaker: string; at: string }[]).map(
        (t) => [t.seq, t.speaker, t.at],
      ),
    ).toEqual([
      [1, "ai", at(3)],
      [2, "self", at(5)],
      [3, "ai", at(5)],
      [4, "self", at(20)],
      [5, "ai", at(20)],
      [6, "self", at(51)],
      [7, "ai", at(51)],
      [8, "self", at(52)],
      [9, "ai", at(52)],
      [10, "ai", at(66)],
    ]);
  });

  it("AI の発言を待つ間に v2 を確定すると、その発言は消え、AI は動かない。無入力の間に中断を押すと最後の入力から中断したことにする", async () => {
    await sendTopic(sparringTopic());
    await open(TODAY);
    clock.set(at(1));
    await answer(TODAY, "v1", { text: "やめる", confidence: 70 });
    clock.set(at(15));
    const paused = await timer(TODAY, "pause");
    expect(timerOf(paused.json)).toMatchObject({
      state: "paused",
      countedSeconds: 60,
    });
    clock.set(at(16));
    const v2 = await answer(TODAY, "v2", { text: "続ける", confidence: 60 });
    // 待っていた発言は消え、代わりに AI のまとめ（CR-048）が待ちに入る。
    expect(turns(v2.json)).toEqual([
      {
        seq: 1,
        speaker: "ai",
        text: "",
        at: null,
        state: "queued",
        summary: true,
      },
    ]);
    expect(timerOf(v2.json)).toMatchObject({
      state: "stopped",
      countedSeconds: 60,
    });
    const { fake, aiRunner } = runner([
      { steps: [{ result: "今日のまとめです。" }] },
      { steps: [{ result: "弱点: 早い" }] },
    ]);
    await aiRunner.runOnce();
    await aiRunner.runOnce();
    await aiRunner.runOnce();
    expect(fake.calls.map((call) => call.purpose)).toEqual([
      "sparring",
      "weakness",
    ]);
    expect(thinking().get(TODAY).turns).toMatchObject([
      { seq: 1, speaker: "ai", text: "今日のまとめです。", summary: true },
    ]);
  });
});

describe("TC232 壁打ちの失敗と送り直し（CR-046）", () => {
  it("AI の発言は1回目の失敗で attempt 2、2回目で失敗。送り直しで待ちに入り、今までの回の段は断る", async () => {
    await sendTopic(sparringTopic());
    await open(TODAY);
    await answer(TODAY, "v1", { text: "やめる", confidence: 70 });
    const failing = runner({ steps: [{ text: "途中" }, { raw: "壊れた行" }] });
    await failing.aiRunner.runOnce();
    await failing.aiRunner.runOnce();
    const failed = thinking().get(TODAY);
    expect(failed.turns).toEqual([
      { seq: 1, speaker: "ai", text: "", at: null, state: "failed" },
    ]);
    expect((await retry(TODAY, "adversary")).status).toBe(409);
    expect((await retry(TODAY, "weakness")).status).toBe(409);
    const retried = await retry(TODAY, "sparring");
    expect(retried.status).toBe(200);
    expect(turns(retried.json)[0]).toMatchObject({ state: "queued" });
    expect((await retry(TODAY, "sparring")).status).toBe(409);
    await runAi("反論");
    expect(thinking().get(TODAY).turns[0]).toMatchObject({
      text: "反論",
      state: "done",
    });

    // 弱点1行の案の失敗。案が無くても本人は確定できる。
    await answer(TODAY, "v2", { text: "続ける", confidence: 60 });
    const failingDraft = runner({ steps: [{ raw: "壊れた行" }] });
    await failingDraft.aiRunner.runOnce();
    await failingDraft.aiRunner.runOnce();
    expect(thinking().get(TODAY).weaknessAi).toEqual({
      state: "failed",
      doneAt: null,
    });
    expect((await retry(TODAY, "weakness")).status).toBe(200);
    expect((await weakness(TODAY, "自分で書いた")).json).toMatchObject({
      status: "done",
      weakness: "自分で書いた",
    });
  });
});

describe("TC232d v2 の後の AI のまとめの失敗と送り直し（CR-048）", () => {
  it("まとめが2回失敗したら、30分を過ぎていても送り直せる。まとめができたら送り直しは断る", async () => {
    await sendTopic(sparringTopic());
    await open(TODAY);
    clock.set(at(1));
    await answer(TODAY, "v1", { text: "やめる", confidence: 70 });
    await runAi("反論");
    clock.set(at(40));
    await answer(TODAY, "v2", { text: "続ける", confidence: 60 });
    const failing = runner({
      steps: [{ raw: "壊れた行" }, { raw: "壊れた行" }],
    });
    await failing.aiRunner.runOnce();
    await failing.aiRunner.runOnce();
    expect(thinking().get(TODAY).turns.at(-1)).toMatchObject({
      speaker: "ai",
      at: null,
      state: "failed",
      summary: true,
    });
    const retried = await retry(TODAY, "sparring");
    expect(retried.status).toBe(200);
    expect(turns(retried.json).at(-1)).toMatchObject({ state: "queued" });
    const done = await runAi("今日のまとめです。");
    expect(done.purpose).toBe("sparring");
    expect(thinking().get(TODAY).turns.at(-1)).toMatchObject({
      text: "今日のまとめです。",
      state: "done",
      summary: true,
    });
    expect((await retry(TODAY, "sparring")).status).toBe(409);
  });
});

describe("TC232b 30分を過ぎた AI の発言（CR-046。Codex の点検の指摘）", () => {
  it("29分で失敗した AI の発言は、30分を過ぎたら送り直せず、待っていた発言は動かさずに消す", async () => {
    await sendTopic(sparringTopic());
    await open(TODAY);
    clock.set(at(1));
    await answer(TODAY, "v1", { text: "やめる", confidence: 70 });
    await runAi("反論");
    for (const minute of [9, 18, 27]) {
      clock.set(at(minute));
      await timer(TODAY, "activity");
    }
    clock.set(at(29));
    await turn(TODAY, "考え");
    const failing = runner({ steps: [{ raw: "壊れた行" }] });
    await failing.aiRunner.runOnce();
    await failing.aiRunner.runOnce();
    expect(thinking().get(TODAY).turns.at(-1)).toMatchObject({
      speaker: "ai",
      state: "failed",
    });
    clock.set(at(31));
    expect((await retry(TODAY, "sparring")).status).toBe(409);

    // 待ちに入った後で30分を過ぎた発言は、AI を呼ばずに消す。
    db.prepare(
      "UPDATE ai_run SET state = 'queued', started_at = NULL, finished_at = NULL, failure_reason = NULL WHERE ai_run_id = (SELECT MAX(ai_run_id) FROM ai_run)",
    ).run();
    const late = runner({ steps: [{ result: "遅い発言" }] });
    await late.aiRunner.runOnce();
    expect(late.fake.calls).toHaveLength(0);
    expect(
      thinking()
        .get(TODAY)
        .turns.map((t) => t.speaker),
    ).toEqual(["ai", "self"]);
  });
});

describe("TC232c 30分をまたいだ AI の発言（CR-046。Codex の点検の指摘）", () => {
  it("29分に始めた AI の発言ができたのが31分なら、残さずに消す", async () => {
    await sendTopic(sparringTopic());
    await open(TODAY);
    clock.set(at(1));
    await answer(TODAY, "v1", { text: "やめる", confidence: 70 });
    await runAi("反論");
    for (const minute of [9, 18, 27]) {
      clock.set(at(minute));
      await timer(TODAY, "activity");
    }
    clock.set(at(29));
    await turn(TODAY, "考え");
    // AI を呼んでいる間に時計が31分へ進む。
    const late = runner(() => {
      clock.set(at(31));
      return { steps: [{ text: "途中の文" }, { result: "遅い発言" }] };
    });
    await late.aiRunner.runOnce();
    expect(late.fake.calls).toHaveLength(1);
    expect(
      thinking()
        .get(TODAY)
        .turns.map((t) => t.speaker),
    ).toEqual(["ai", "self"]);
  });
});

describe("TC233 今までのお題の後方互換（CR-046）", () => {
  it("壁打ち役の指示が無いお題は、反論1回と評価のまま進み、新しい欄は空で返す。壁打ちの API は断る", async () => {
    await sendTopic({
      ...sparringTopic(),
      kind: "judgment",
      sparringRoleMd: undefined,
      essenceMd: undefined,
      previousScoreMd: undefined,
      adversaryRoleMd: "反論役",
      judgeRoleMd: "評価役",
    });
    const opened = await open(TODAY);
    expect(opened.json).toMatchObject({
      mode: "classic",
      turns: [],
      timer: null,
      essenceMd: null,
      previousScoreMd: null,
      weaknessAi: { state: null, doneAt: null },
    });
    const v1 = await answer(TODAY, "v1", { text: "答え", confidence: 70 });
    expect(v1.json).toMatchObject({
      status: "awaiting_adversary",
      adversary: { state: "queued" },
    });
    expect((await turn(TODAY, "発言")).status).toBe(409);
    expect((await timer(TODAY, "pause")).status).toBe(409);
    expect((await retry(TODAY, "sparring")).status).toBe(409);
    const call = await runAi("反論");
    expect(call.purpose).toBe("adversary");
    expect(thinking().get(TODAY).status).toBe("awaiting_v2");
    const sent = await record(TODAY);
    expect(sent).toMatchObject({
      mode: "classic",
      turns: [],
      pauses: [],
      countedSeconds: null,
      sparringSeconds: null,
      adversaryMd: "反論",
    });
  });
});

describe("TC234 0015-thinking-sparring.sql（DD-03 5章。CR-046）", () => {
  it("0014 までの DB に当てても、お題と記録と ai_run の行が残り、壁打ちの回の規則が効く", () => {
    const other = openDatabase(join(dir, "old.db"));
    const all = readMigrations(MIGRATIONS_DIR);
    applyMigrations(
      other,
      all.filter((m) => m.version <= 14),
      clock,
    );
    const T = "2026-11-30T08:00:00.000+09:00";
    other
      .prepare(
        "INSERT INTO thinking_topic (thinking_date, kind, theme, topic_md, answer_format_md, adversary_role_md, judge_role_md, received_at) VALUES ('2026-11-30', 'taste', 'テーマ', 'お題', '型', '反論役', '評価役', ?)",
      )
      .run(T);
    other
      .prepare(
        "INSERT INTO thinking_record (thinking_date, opened_at, v1_text, v1_confidence, v1_locked_at, adversary_md, adversary_done_at) VALUES ('2026-11-30', ?, 'v1', 50, ?, '反論', ?)",
      )
      .run(T, T, T);
    other
      .prepare(
        "INSERT INTO ai_run (purpose, state, thinking_date, attempt, created_at, started_at, finished_at) VALUES ('adversary', 'done', '2026-11-30', 1, ?, ?, ?)",
      )
      .run(T, T, T);
    expect(applyMigrations(other, all, clock)).toContain(15);
    expect(
      other
        .prepare(
          "SELECT kind, adversary_role_md, sparring_role_md FROM thinking_topic",
        )
        .all(),
    ).toEqual([
      { kind: "taste", adversary_role_md: "反論役", sparring_role_md: null },
    ]);
    expect(
      other
        .prepare(
          "SELECT adversary_md, last_activity_at, weakness_draft_done_at FROM thinking_record",
        )
        .all(),
    ).toEqual([
      {
        adversary_md: "反論",
        last_activity_at: null,
        weakness_draft_done_at: null,
      },
    ]);
    expect(
      other.prepare("SELECT purpose, thinking_date FROM ai_run").all(),
    ).toEqual([{ purpose: "adversary", thinking_date: "2026-11-30" }]);
    expect(other.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    // 反論役と評価役のどちらも壁打ち役の指示も無いお題は入れられない。
    expect(() =>
      other
        .prepare(
          "INSERT INTO thinking_topic (thinking_date, kind, theme, topic_md, answer_format_md, adversary_role_md, received_at) VALUES ('2026-12-01', 'purpose', 'テーマ', 'お題', '型', '反論役', ?)",
        )
        .run(T),
    ).toThrow();
    other
      .prepare(
        "INSERT INTO thinking_topic (thinking_date, kind, theme, topic_md, answer_format_md, sparring_role_md, received_at) VALUES ('2026-12-01', 'mechanism', 'テーマ', 'お題', '型', '壁打ち役', ?)",
      )
      .run(T);
    other
      .prepare(
        "INSERT INTO ai_run (purpose, state, thinking_date, attempt, created_at) VALUES ('sparring', 'queued', '2026-11-30', 1, ?)",
      )
      .run(T);
    other.close();
  });
});

// CR-047: AI の発言は 400字の内側の最後の文の終わりで切る（12/16 の最初の発言が文の途中で切れた）。
describe("capAiTurn", () => {
  it("上限の内側の最後の文の終わりで切り、文の終わりが前半にしか無ければ上限で切る", () => {
    const sentence = "あ".repeat(299) + "。";
    expect(capAiTurn(sentence + "い".repeat(200))).toBe(sentence);
    expect(capAiTurn("短い。")).toBe("短い。");
    const early = "あ".repeat(10) + "。";
    expect(capAiTurn(early + "い".repeat(500))).toBe(
      early + "い".repeat(400 - early.length),
    );
  });
});
