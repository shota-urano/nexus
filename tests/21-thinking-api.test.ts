import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDeviceApiContext } from "../src/app/api/_entry/device-api";
import {
  getThinkingRecordForSender,
  listThinking,
  openThinking,
  postThinkingTopic,
  putThinkingAnswer,
  putThinkingWeakness,
  retryThinkingRun,
} from "../src/app/api/_entry/thinking";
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
import { createFakeClock } from "../src/server/shared/clock";
import { createLogger } from "../src/server/shared/logger";
import { MESSAGES } from "../src/server/shared/messages";
import { createSecret, hashSecret } from "../src/server/shared/secret";
import { createThinking } from "../src/server/thinking";
import { NOW, migrate } from "./fixtures/news";

// 21-thinking の実装単位1〜2: お題の受け取り（IF-019。FN-060）、表示と答えの確定（FN-061）、
// 反論と評価の AI の実行（FN-062。M25、M26）、弱点1行（FN-063）、記録の提供（IF-020。FN-064）、
// ホームの値（FN-020）、マイグレーション 0011。CR-038。受け入れ基準は DD-10 TC202〜TC207。
// NOW は 2026-12-01（火）08:00。

const ORIGIN = "http://localhost:48401";
const SENDER = "http://127.0.0.1:48400";
const TODAY = "2026-12-01";

let dir: string;
let db: Database;
let K1: string;
let KS: string;
let KB: string;
const clock = createFakeClock(NOW);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nexus-thinking-"));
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
});

afterEach(() => {
  if (db.isOpen) db.close();
  rmSync(dir, { recursive: true, force: true });
});

const logger = () =>
  createLogger({ process: "web", clock, dir: join(dir, "logs") });
const thinking = () => createThinking({ db, clock });
const senderContext = () => ({
  logger: logger(),
  senderKeys: createSenderKeys({ db, clock }),
  thinking: thinking(),
});
const deviceContext = () => ({
  deviceApi: createDeviceApiContext({
    clock,
    logger: logger(),
    origin: ORIGIN,
    deviceKeys: createDeviceKeyVerifier({ db, clock }),
  }),
  thinking: thinking(),
});

function topic(date = TODAY, extra: Record<string, unknown> = {}) {
  return {
    date,
    kind: "judgment",
    theme: "限定合理性",
    topicMd: "いちばんよいものを選ぶべきか",
    answerFormatMd: "結論、根拠、反対の意見",
    evidenceMd: "証拠: 満足化の実験",
    adversaryRoleMd: "あなたは反論役。弱いところを突く。",
    judgeRoleMd: "あなたは評価役。5つの観点で評価する。",
    weaknessLogMd: "- 11-28 根拠が曖昧",
    ...extra,
  };
}

async function sendTopic(body: unknown, key = KS) {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  const response = await postThinkingTopic(senderContext())(
    new Request(`${SENDER}/api/thinking/topics`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: raw,
    }),
  );
  return {
    status: response.status,
    json: (await response.json()) as Record<string, unknown>,
  };
}

async function record(date: string, key = KS) {
  const response = await getThinkingRecordForSender(senderContext())(
    new Request(`${SENDER}/api/thinking/records/${date}`, {
      headers: { authorization: `Bearer ${key}` },
    }),
    { params: Promise.resolve({ date }) },
  );
  return {
    status: response.status,
    json: (await response.json()) as Record<string, unknown>,
  };
}

function device(method: string, path: string, body?: unknown, origin = ORIGIN) {
  const headers: Record<string, string> = {
    cookie: `nexus_device=${K1}`,
    "content-type": "application/json",
    origin,
  };
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function answer(
  date: string,
  step: string,
  body: unknown,
  origin = ORIGIN,
) {
  const response = await putThinkingAnswer(deviceContext())(
    device("PUT", `/api/app/thinking/${date}/answers/${step}`, body, origin),
    { params: Promise.resolve({ date, step }) },
  );
  return {
    status: response.status,
    json: (await response.json()) as Record<string, unknown>,
  };
}

async function weakness(date: string, text: string) {
  const response = await putThinkingWeakness(deviceContext())(
    device("PUT", `/api/app/thinking/${date}/weakness`, { text }),
    { params: Promise.resolve({ date }) },
  );
  return {
    status: response.status,
    json: (await response.json()) as Record<string, unknown>,
  };
}

async function retry(date: string, step: string) {
  const response = await retryThinkingRun(deviceContext())(
    device("POST", `/api/app/thinking/${date}/retry`, { step }),
    { params: Promise.resolve({ date }) },
  );
  return {
    status: response.status,
    json: (await response.json()) as Record<string, unknown>,
  };
}

async function open(date: string) {
  const response = await openThinking(deviceContext())(
    device("POST", `/api/app/thinking/${date}/opened`),
    { params: Promise.resolve({ date }) },
  );
  return {
    status: response.status,
    json: (await response.json()) as Record<string, unknown>,
  };
}

async function list() {
  const response = await listThinking(deviceContext())(
    device("GET", "/api/app/thinking"),
  );
  return (await response.json()) as {
    today: string;
    isRestDay: boolean;
    items: Record<string, unknown>[];
  };
}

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

const runs = () =>
  db
    .prepare(
      "SELECT purpose, state, thinking_date, attempt FROM ai_run ORDER BY ai_run_id",
    )
    .all();
const messageId = (json: Record<string, unknown>) =>
  (json.error as { messageId: string }).messageId;

const EVALUATION = "観点ごとの評価。\n\n弱点: 根拠を数で示さない";

describe("TC202 お題の受け取り（FN-060、IF-019、RD-03 R59）", () => {
  it("作り、送り直しは v1 の前だけ置き換え、別の鍵と形の違いと大きすぎを断る", async () => {
    expect((await sendTopic(topic())).json).toEqual({
      date: TODAY,
      created: true,
    });
    expect((await sendTopic(topic(TODAY, { theme: "置き換え" }))).json).toEqual(
      { date: TODAY, created: false },
    );
    await answer(TODAY, "v1", { text: "答え", confidence: 60 });
    const late = await sendTopic(topic(TODAY, { theme: "遅い" }));
    expect(late.status).toBe(409);
    expect(messageId(late.json)).toBe("MSG-075");
    expect(db.prepare("SELECT theme FROM thinking_topic").get()?.theme).toBe(
      "置き換え",
    );

    expect((await sendTopic(topic("2026-12-02"), KB)).status).toBe(401);
    const bad = await sendTopic(topic("2026-12-02", { kind: "chat" }));
    expect(bad.status).toBe(400);
    expect(messageId(bad.json)).toBe("MSG-033");
    expect(
      (await sendTopic(topic("2026-12-02", { evidenceMd: "x".repeat(300000) })))
        .status,
    ).toBe(413);
    expect(
      db.prepare("SELECT COUNT(*) AS n FROM thinking_topic").get()?.n,
    ).toBe(1);
  });
});

describe("TC203 表示と答えの確定（FN-061、RD-03 R53、R54）", () => {
  it("一覧と進み具合、初めて開いた日時、v1 の前は証拠パックを返さない、段の違いを断る", async () => {
    await sendTopic(topic("2026-11-30"));
    await sendTopic(topic());
    await answer("2026-11-30", "v1", { text: "昨日の答え", confidence: 40 });

    const all = await list();
    expect(all.today).toBe(TODAY);
    expect(all.isRestDay).toBe(false);
    expect(all.items.map((i) => [i.date, i.status])).toEqual([
      [TODAY, "not_started"],
      ["2026-11-30", "awaiting_adversary"],
    ]);

    const first = await open(TODAY);
    expect(first.json).toMatchObject({
      openedAt: NOW,
      evidenceMd: null,
      v1: null,
      status: "not_started",
    });
    clock.set("2026-12-01T09:00:00.000+09:00");
    expect((await open(TODAY)).json.openedAt).toBe(NOW);

    expect(
      (await answer(TODAY, "v1", { text: "答え", confidence: 35 })).status,
    ).toBe(400);
    expect(
      (await answer(TODAY, "v1", { text: "  ", confidence: 30 })).status,
    ).toBe(400);
    const locked = await answer(TODAY, "v1", { text: "答え", confidence: 70 });
    expect(locked.status).toBe(200);
    expect(locked.json).toMatchObject({
      status: "awaiting_adversary",
      evidenceMd: "証拠: 満足化の実験",
      v1: { text: "答え", confidence: 70 },
      adversary: { state: "queued", text: "", doneAt: null },
    });
    const again = await answer(TODAY, "v1", { text: "直す", confidence: 70 });
    expect(again.status).toBe(409);
    expect(messageId(again.json)).toBe("MSG-076");
    expect(
      (await answer(TODAY, "v2", { text: "早い", confidence: 70 })).status,
    ).toBe(409);
    expect(
      (await answer(TODAY, "v2", { text: "x", confidence: 70 }, "https://x"))
        .status,
    ).toBe(403);
    expect((await open("2026-10-01")).status).toBe(404);
  });
});

describe("TC204 反論と評価の AI の実行（FN-062、3章 P07、M25、M26、X-02 ADR-023）", () => {
  it("ツール無しと opus で動かし、渡す内容を段ごとに分け、評価の弱点の行を下書きにする", async () => {
    await sendTopic(topic());
    await answer(TODAY, "v1", { text: "私の答え", confidence: 70 });
    const first = runner({
      steps: [{ text: "反論の" }, { text: "本文" }, { result: "反論の本文" }],
    });
    await first.aiRunner.runOnce();
    const adversaryCall = first.fake.calls[0];
    expect(adversaryCall.purpose).toBe("adversary");
    const tools = adversaryCall.args.indexOf("--tools");
    expect(adversaryCall.args[tools + 1]).toBe("");
    const model = adversaryCall.args.indexOf("--model");
    expect(adversaryCall.args[model + 1]).toBe("opus");
    expect(adversaryCall.stdin).toContain("あなたは反論役。弱いところを突く。");
    expect(adversaryCall.stdin).toContain("私の答え");
    expect(adversaryCall.stdin).toContain("証拠: 満足化の実験");
    expect(adversaryCall.stdin).not.toContain("あなたは評価役");
    expect(adversaryCall.stdin).not.toContain("根拠が曖昧");

    const afterAdversary = thinking().get(TODAY);
    expect(afterAdversary.adversary).toMatchObject({
      state: "done",
      text: "反論の本文",
    });
    expect(afterAdversary.status).toBe("awaiting_v2");

    await answer(TODAY, "v2", { text: "答え直し", confidence: 80 });
    const second = runner({ steps: [{ result: EVALUATION }] });
    await second.aiRunner.runOnce();
    const judgeCall = second.fake.calls[0];
    expect(judgeCall.purpose).toBe("judge");
    expect(judgeCall.stdin).toContain("あなたは評価役。5つの観点で評価する。");
    for (const part of ["私の答え", "反論の本文", "答え直し", "根拠が曖昧"]) {
      expect(judgeCall.stdin).toContain(part);
    }
    expect(judgeCall.stdin).toContain("弱点: ");
    const done = thinking().get(TODAY);
    expect(done).toMatchObject({
      status: "awaiting_weakness",
      weaknessDraft: "根拠を数で示さない",
      evaluation: { state: "done", text: EVALUATION },
    });
  });
});

describe("TC205 反論の失敗と送り直し（FN-062 異常系、RD-03 R58）", () => {
  it("1回目の失敗で attempt 2 が待ちに入り、2回目で失敗。送り直しで attempt 1 が待ちに入り、2回目の求めは断る", async () => {
    await sendTopic(topic());
    await answer(TODAY, "v1", { text: "答え", confidence: 70 });
    const failing = runner({ steps: [{ text: "途中" }, { raw: "壊れた行" }] });
    await failing.aiRunner.runOnce();
    await failing.aiRunner.runOnce();
    expect(runs()).toEqual([
      {
        purpose: "adversary",
        state: "failed",
        thinking_date: TODAY,
        attempt: 1,
      },
      {
        purpose: "adversary",
        state: "failed",
        thinking_date: TODAY,
        attempt: 2,
      },
    ]);
    expect(thinking().get(TODAY).adversary).toMatchObject({
      state: "failed",
      doneAt: null,
    });
    const retried = await retry(TODAY, "adversary");
    expect(retried.status).toBe(200);
    expect(retried.json).toMatchObject({
      adversary: { state: "queued", text: "" },
    });
    expect((await retry(TODAY, "adversary")).status).toBe(409);
    expect((await retry(TODAY, "judge")).status).toBe(409);
  });
});

describe("TC206 弱点1行の確定と記録の提供（FN-063、FN-064、IF-020）", () => {
  it("確定で完了と所要時間、記録を返し、無い日付、形の違い、別の鍵を断る", async () => {
    await sendTopic(topic());
    clock.set("2026-12-01T09:00:00.000+09:00");
    await open(TODAY);
    await answer(TODAY, "v1", { text: "答え", confidence: 70 });
    await runner({ steps: [{ result: "反論" }] }).aiRunner.runOnce();
    await answer(TODAY, "v2", { text: "答え直し", confidence: 80 });
    await runner({ steps: [{ result: EVALUATION }] }).aiRunner.runOnce();

    clock.set("2026-12-01T10:30:00.000+09:00");
    expect((await weakness(TODAY, "")).status).toBe(400);
    expect((await weakness(TODAY, "x".repeat(201))).status).toBe(400);
    const done = await weakness(TODAY, " 根拠を数で示さない ");
    expect(done.json).toMatchObject({
      status: "done",
      weakness: "根拠を数で示さない",
      durationMinutes: 90,
    });
    expect((await weakness(TODAY, "もう一度")).status).toBe(409);

    const got = await record(TODAY);
    expect(got.json).toMatchObject({
      date: TODAY,
      kind: "judgment",
      status: "done",
      v1: "答え",
      v1Confidence: 70,
      adversaryMd: "反論",
      v2: "答え直し",
      v2Confidence: 80,
      evaluationMd: EVALUATION,
      weakness: "根拠を数で示さない",
      durationMinutes: 90,
    });
    const missing = await record("2026-10-01");
    expect(missing.status).toBe(404);
    expect((missing.json.error as { message: string }).message).toBe(
      MESSAGES["MSG-077"].text.replace("{日付}", "2026-10-01"),
    );
    expect((await record("2026-1")).status).toBe(400);
    expect((await record(TODAY, KB)).status).toBe(401);
  });
});

describe("TC207 ホームの Thinking と 0011-thinking.sql（FN-020、DD-03 5章）", () => {
  it("0011 を当てても ai_run の行が残り、ホームに今日の種目と進み具合と持ち越しと土日が出る", async () => {
    const other = openDatabase(join(dir, "old.db"));
    const all = readMigrations(MIGRATIONS_DIR);
    applyMigrations(
      other,
      all.filter((m) => m.version <= 10),
      clock,
    );
    other
      .prepare(
        "INSERT INTO delivery (sender, target_date, received_at, item_count, result) VALUES ('brain-harness', '2026-12-01', ?, 1, 'accepted')",
      )
      .run(NOW);
    other
      .prepare(
        "INSERT INTO ai_run (purpose, state, relate_delivery_id, attempt, created_at) VALUES ('relate', 'queued', 1, 1, ?)",
      )
      .run(NOW);
    expect(applyMigrations(other, all, clock)).toContain(11);
    expect(
      other.prepare("SELECT purpose, thinking_date FROM ai_run").all(),
    ).toEqual([{ purpose: "relate", thinking_date: null }]);
    expect(other.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    other.close();

    const home = () => createHomeView({ db, clock }).getHome().thinking;
    expect(home()).toEqual({
      isRestDay: false,
      today: null,
      carryoverCount: 0,
    });
    await sendTopic(topic("2026-11-30"));
    await sendTopic(topic());
    await answer(TODAY, "v1", { text: "答え", confidence: 70 });
    expect(home()).toEqual({
      isRestDay: false,
      today: {
        date: TODAY,
        kind: "judgment",
        status: "awaiting_adversary",
        previousScoreLine: null,
      },
      carryoverCount: 1,
    });
    // 土日もお休みの日にしない（CR-046）。
    clock.set("2026-12-05T08:00:00.000+09:00");
    expect(home()).toEqual({
      isRestDay: false,
      today: null,
      carryoverCount: 2,
    });
  });
});
