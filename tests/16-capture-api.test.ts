import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  listCapturesForSender,
  markCapturesTaken,
  postCapture,
} from "../src/app/api/_entry/capture";
import { postQuestion } from "../src/app/api/_entry/conversation";
import { createDeviceApiContext } from "../src/app/api/_entry/device-api";
import { parseCaptureCommand } from "../src/contracts/capture";
import { createDeviceKeyVerifier } from "../src/server/auth/device-key";
import { createSenderKeys } from "../src/server/auth/sender-key";
import { createCaptures } from "../src/server/captures";
import { createChat } from "../src/server/chat";
import { type Database, openDatabase } from "../src/server/db/connection";
import { createFakeClock } from "../src/server/shared/clock";
import { createLogger } from "../src/server/shared/logger";
import { formatMessage } from "../src/server/shared/messages";
import { createSecret, hashSecret } from "../src/server/shared/secret";
import { NOW, insertD1News, migrate } from "./fixtures/news";

// 16-capture の実装単位1〜2: チャットからの書き残し（CR-031）。
// 書き残しを残す `postCapture`（FN-043）、AI に渡す質問は3つのコマンドを断る（FN-015）、
// brain-harness が読む `listCapturesForSender` と受け取りを返す `markCapturesTaken`（FN-044、IF-013）。
// 受け入れ基準は DD-10 TC166〜TC169。

const ORIGIN = "http://localhost:48401";

let dir: string;
let db: Database;
let K1: string;
let KC: string;
let KB: string;
let A1: number;
const clock = createFakeClock(NOW);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nexus-capture-"));
  clock.set(NOW);
  db = openDatabase(join(dir, "nexus.db"));
  migrate(db);
  A1 = insertD1News(db).A1;
  const keys = createSenderKeys({ db, clock });
  KC = keys.issue("brain-capture").key;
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

function deviceApi() {
  return createDeviceApiContext({
    clock,
    logger: logger(),
    origin: ORIGIN,
    deviceKeys: createDeviceKeyVerifier({ db, clock }),
  });
}

async function capture(body: unknown) {
  const response = await postCapture({
    deviceApi: deviceApi(),
    captures: createCaptures({ db, clock }),
  })(
    new Request(`${ORIGIN}/api/app/captures`, {
      method: "POST",
      headers: {
        cookie: `nexus_device=${K1}`,
        origin: ORIGIN,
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

function senderContext() {
  return {
    logger: logger(),
    senderKeys: createSenderKeys({ db, clock }),
    captures: createCaptures({ db, clock }),
  };
}

async function readPending(key = KC) {
  const response = await listCapturesForSender(senderContext())(
    new Request("http://127.0.0.1:48400/api/captures", {
      headers: { authorization: `Bearer ${key}` },
    }),
  );
  return {
    status: response.status,
    json: (await response.json()) as {
      items?: Record<string, unknown>[];
      error?: { messageId: string };
    },
  };
}

async function taken(body: unknown, key = KC) {
  const response = await markCapturesTaken(senderContext())(
    new Request("http://127.0.0.1:48400/api/captures/taken", {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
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

const count = (table: string) =>
  Number(
    (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n,
  );

describe("TC166 書き残しを残す（FN-043。RD-03 R30〜R32、NFR-016）", () => {
  it("3つのコマンドを読み分け、ほかの文はコマンドにしない", () => {
    expect(parseCaptureCommand("/memo すごく分かりやすい")).toEqual({
      kind: "memo",
      text: "すごく分かりやすい",
    });
    expect(parseCaptureCommand("  /try\n自分でも試す ")).toEqual({
      kind: "try",
      text: "自分でも試す",
    });
    expect(parseCaptureCommand("/neta")).toEqual({ kind: "neta", text: "" });
    expect(parseCaptureCommand("/memos 違う")).toBeNull();
    expect(parseCaptureCommand("memo 違う")).toBeNull();
    expect(parseCaptureCommand("これは /memo ではない")).toBeNull();
  });

  it("/memo は開いている記事の見出し、元の記事の URL、案内の写しと一言を残し、会話と AI の実行を作らない", async () => {
    const before = {
      conversation: count("conversation"),
      message: count("message"),
      aiRun: count("ai_run"),
    };
    const result = await capture({
      kind: "memo",
      text: "すごく分かりやすい",
      target: { kind: "article", contentId: A1 },
    });
    expect(result.status).toBe(201);
    expect(result.json).toMatchObject({
      kind: "memo",
      text: "すごく分かりやすい",
      createdAt: NOW,
    });
    expect(typeof result.json.contentTitle).toBe("string");
    expect({
      conversation: count("conversation"),
      message: count("message"),
      aiRun: count("ai_run"),
    }).toEqual(before);
    const items = (await readPending()).json.items ?? [];
    expect(items).toHaveLength(1);
    const content = items[0].content as Record<string, unknown>;
    expect(content).toMatchObject({
      contentId: A1,
      kind: "news",
      title: result.json.contentTitle,
      phrase: null,
      sentence: null,
    });
    expect(String(content.url)).toMatch(/^https?:\/\//);
    expect(String(content.materialMd)).toContain("種類: ニュースの記事");
  });

  it("/try は選んだ語句と文を添え、/neta は内容が無くても文だけで残す", async () => {
    expect(
      (
        await capture({
          kind: "try",
          text: "自分でも試す",
          target: {
            kind: "phrase",
            contentId: A1,
            phrase: "関係",
            sentence: "記事どうしの関係",
          },
        })
      ).status,
    ).toBe(201);
    expect(
      (await capture({ kind: "neta", text: "https://example.com 面白い" }))
        .status,
    ).toBe(201);
    const items = (await readPending()).json.items ?? [];
    expect(items.map((item) => item.kind)).toEqual(["try", "neta"]);
    expect(items[0].content).toMatchObject({
      phrase: "関係",
      sentence: "記事どうしの関係",
    });
    expect(items[1]).toMatchObject({
      text: "https://example.com 面白い",
      content: null,
    });
  });

  it("内容の無い /memo は MSG-054、空の文は MSG-019、無い内容は 404 で、何も残さない", async () => {
    const noTarget = await capture({ kind: "memo", text: "一言" });
    expect(noTarget.status).toBe(400);
    expect((noTarget.json.error as Record<string, string>).message).toBe(
      formatMessage("MSG-054"),
    );
    expect((await capture({ kind: "try", text: "  " })).status).toBe(400);
    expect(
      (
        await capture({
          kind: "memo",
          text: "一言",
          target: { kind: "page", contentId: 999999 },
        })
      ).status,
    ).toBe(404);
    expect(count("capture")).toBe(0);
  });
});

describe("TC167 AI に渡す質問は3つのコマンドで始まる文を断る（FN-015。NFR-016）", () => {
  it("/memo で始まる質問は 400 と MSG-019 で、発言も AI の実行も作らない", async () => {
    const chat = createChat({ db, clock });
    const conversationId = chat.createConversation({
      kind: "article",
      contentId: A1,
    }).conversation.conversationId;
    const before = { message: count("message"), aiRun: count("ai_run") };
    const response = await postQuestion({ deviceApi: deviceApi(), chat })(
      new Request(
        `${ORIGIN}/api/app/conversations/${conversationId}/questions`,
        {
          method: "POST",
          headers: {
            cookie: `nexus_device=${K1}`,
            origin: ORIGIN,
            "content-type": "application/json",
          },
          body: JSON.stringify({ text: "/memo これは AI に渡さない" }),
        },
      ),
      { params: Promise.resolve({ conversationId: String(conversationId) }) },
    );
    expect(response.status).toBe(400);
    expect({ message: count("message"), aiRun: count("ai_run") }).toEqual(
      before,
    );
  });
});

describe("TC168 brain-harness が書き残しを読み、受け取りを返す（FN-044、IF-013。RD-03 R33）", () => {
  it("まだ渡していない書き残しを古い順に返し、受け取った分は次から返さず、消さない", async () => {
    await capture({ kind: "try", text: "一つ目" });
    clock.set("2026-12-01T08:01:00.000+09:00");
    await capture({ kind: "neta", text: "二つ目" });
    clock.set("2026-12-01T08:02:00.000+09:00");
    await capture({ kind: "try", text: "三つ目" });
    const first = await readPending();
    expect(first.status).toBe(200);
    const items = first.json.items ?? [];
    expect(items.map((item) => item.text)).toEqual([
      "一つ目",
      "二つ目",
      "三つ目",
    ]);
    const ids = items.map((item) => Number(item.captureId));

    clock.set("2026-12-01T09:00:00.000+09:00");
    expect(await taken({ captureIds: [ids[0], ids[1]] })).toEqual({
      status: 200,
      json: { takenCount: 2 },
    });
    expect(
      ((await readPending()).json.items ?? []).map((item) => item.text),
    ).toEqual(["三つ目"]);
    expect(count("capture")).toBe(3);

    clock.set("2026-12-01T10:00:00.000+09:00");
    expect((await taken({ captureIds: [ids[0], 999] })).json).toEqual({
      takenCount: 0,
    });
    expect(
      db
        .prepare("SELECT taken_at FROM capture WHERE capture_id = ?")
        .get(ids[0]),
    ).toEqual({ taken_at: "2026-12-01T09:00:00.000+09:00" });
  });

  it("brain-harness の鍵は MSG-032 で断り、受け取りの本文の形が違えば MSG-033", async () => {
    const wrong = await readPending(KB);
    expect(wrong.status).toBe(401);
    expect(wrong.json.error?.messageId).toBe("MSG-032");
    expect((await taken({ captureIds: [1] }, KB)).status).toBe(401);
    const bad = await taken({ captureIds: [1, 1] });
    expect(bad.status).toBe(400);
    expect((bad.json.error as Record<string, string>).messageId).toBe(
      "MSG-033",
    );
  });
});

describe("TC169 DB の移行 0005（DD-03 5章。CR-031）", () => {
  it("配信元の鍵に brain-capture を作れ、ほかの配信元の鍵は残る", () => {
    const senders = db
      .prepare("SELECT sender FROM sender_key ORDER BY sender")
      .all()
      .map((row) => row.sender);
    expect(senders).toEqual(["brain-capture", "brain-harness"]);
    expect(createSenderKeys({ db, clock }).verify(KC, "IF-013")).toBe(
      "brain-capture",
    );
    expect(createSenderKeys({ db, clock }).verify(KC, "IF-001")).toBeNull();
  });
});
