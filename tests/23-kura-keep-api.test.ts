import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDeviceApiContext } from "../src/app/api/_entry/device-api";
import {
  addKuraKeepNote,
  getKuraKeep,
  listKuraKeepsForSender,
  markKuraKeepsTaken,
  putKuraKeep,
} from "../src/app/api/_entry/kura-keep";
import type { KuraKeep } from "../src/contracts/kura-keep";
import { createDeviceKeyVerifier } from "../src/server/auth/device-key";
import { createSenderKeys } from "../src/server/auth/sender-key";
import { createCaptures } from "../src/server/captures";
import {
  createKuraKeeps,
  type KuraKeepForSender,
} from "../src/server/captures/keeps";
import { type Database, openDatabase } from "../src/server/db/connection";
import { createFakeClock } from "../src/server/shared/clock";
import { createLogger } from "../src/server/shared/logger";
import { createSecret, hashSecret } from "../src/server/shared/secret";
import { insertD1News, migrate, NOW } from "./fixtures/news";

// 16-capture の 11章（CR-050）: 記事の画面のアイコンから蔵に入れる API（FN-072）と、蔵が取りに来る口（FN-073、IF-024）。
// 受け入れ基準は DD-10 TC239、TC240。

const ORIGIN = "http://localhost:48401";
const clock = createFakeClock(NOW);

let dir: string;
let db: Database;
let K1: string;
let KU: string;
let KC: string;
let A1: number;
let sourceUrl: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nexus-kura-keep-"));
  clock.set(NOW);
  db = openDatabase(join(dir, "nexus.db"));
  migrate(db);
  A1 = insertD1News(db).A1;
  sourceUrl = String(
    db.prepare("SELECT source_url FROM article WHERE content_id = ?").get(A1)
      ?.source_url,
  );
  const keys = createSenderKeys({ db, clock });
  KU = keys.issue("kura-capture").key;
  KC = keys.issue("brain-capture").key;
  K1 = createSecret();
  db.prepare(
    "INSERT INTO device (device_name, device_key_hash, registered_at, last_used_at) VALUES ('ipad', ?, ?, ?)",
  ).run(hashSecret(K1), NOW, NOW);
});

afterEach(() => {
  if (db.isOpen) db.close();
  rmSync(dir, { recursive: true, force: true });
});

const logger = () =>
  createLogger({ process: "web", clock, dir: join(dir, "logs") });

async function device(
  method: "GET" | "PUT" | "POST",
  body?: unknown,
  contentId: number | string = A1,
  cookie = `nexus_device=${K1}`,
) {
  const context = {
    deviceApi: createDeviceApiContext({
      clock,
      logger: logger(),
      origin: ORIGIN,
      deviceKeys: createDeviceKeyVerifier({ db, clock }),
    }),
    kuraKeeps: createKuraKeeps({ db, clock }),
  };
  const run = { GET: getKuraKeep, PUT: putKuraKeep, POST: addKuraKeepNote }[
    method
  ];
  const response = await run(context)(
    new Request(`${ORIGIN}/api/app/contents/${contentId}/kura`, {
      method,
      headers: { cookie, origin: ORIGIN },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { params: Promise.resolve({ contentId: String(contentId) }) },
  );
  const json = (await response.json()) as KuraKeep & {
    error?: { messageId: string };
  };
  return { status: response.status, json };
}

const sender = () => ({
  logger: logger(),
  senderKeys: createSenderKeys({ db, clock }),
  kuraKeeps: createKuraKeeps({ db, clock }),
});

async function pending(key = KU) {
  const response = await listKuraKeepsForSender(sender())(
    new Request("http://127.0.0.1:48400/api/captures/keeps", {
      headers: { authorization: `Bearer ${key}` },
    }),
  );
  const json = (await response.json()) as { items: KuraKeepForSender[] };
  return { status: response.status, items: json.items };
}

async function taken(items: unknown, key = KU) {
  const response = await markKuraKeepsTaken(sender())(
    new Request("http://127.0.0.1:48400/api/captures/keeps/taken", {
      method: "POST",
      headers: { authorization: `Bearer ${key}` },
      body: JSON.stringify({ items }),
    }),
  );
  const json = (await response.json()) as { takenCount: number };
  return { status: response.status, count: json.takenCount };
}

const receipt = (items: KuraKeepForSender[]) =>
  items.map(({ key, revision }) => ({ key, revision }));

describe("TC239 アイコンから入れる・一言・取り消す（FN-072）", () => {
  it("入れると印が付き、2回押しても1件のまま", async () => {
    expect((await device("GET")).json).toEqual({
      contentId: A1,
      isKept: false,
      notes: [],
    });
    for (let i = 0; i < 2; i += 1) {
      expect(await device("PUT", { isKept: true })).toMatchObject({
        status: 200,
        json: { isKept: true },
      });
    }
    expect((await device("GET")).json.isKept).toBe(true);
    const { items } = await pending();
    expect(items).toHaveLength(1);
    expect(items[0].revision).toBe(1);
  });

  it("一言は本人の文のまま残り、同じ文の送り直しでは増えない。入れていない記事に送ると、入れてから付く", async () => {
    const text = "  ここの “図” が\\n 良い ";
    for (let i = 0; i < 2; i += 1) {
      const { status, json } = await device("POST", { text });
      expect(status).toBe(201);
      expect(json.isKept).toBe(true);
      expect(json.notes.map((note) => note.text)).toEqual([text]);
    }
    await device("POST", { text: "あとから" });
    expect((await device("GET")).json.notes.map((note) => note.text)).toEqual([
      text,
      "あとから",
    ]);
  });

  it("英語の教材・無い記事・空の一言・長すぎる一言・鍵なしは断る", async () => {
    const english = Number(
      db
        .prepare(
          "INSERT INTO content (kind, title, target_date, received_at) VALUES ('english', '教材', '2026-12-01', ?)",
        )
        .run(NOW).lastInsertRowid,
    );
    expect((await device("PUT", { isKept: true }, english)).status).toBe(400);
    expect((await device("PUT", { isKept: true }, 999_999)).status).toBe(404);
    expect((await device("PUT", { isKept: true }, "x")).status).toBe(400);
    expect((await device("PUT", { isKept: 1 })).status).toBe(400);
    expect((await device("POST", { text: " \n" })).status).toBe(400);
    expect((await device("POST", { text: "あ".repeat(4001) })).status).toBe(
      400,
    );
    expect((await device("PUT", { isKept: true }, A1, "")).status).toBe(401);
    expect((await device("GET")).json.isKept).toBe(false);
  });

  it("残せなかったら 500 で、操作ごとの MSG を返す", async () => {
    db.exec(
      "CREATE TRIGGER stop BEFORE INSERT ON kura_keep BEGIN SELECT RAISE(ABORT, 'x'); END",
    );
    const put = await device("PUT", { isKept: true });
    expect([put.status, put.json.error?.messageId]).toEqual([500, "MSG-084"]);
    const note = await device("POST", { text: "一言" });
    expect([note.status, note.json.error?.messageId]).toEqual([500, "MSG-086"]);
    db.exec("DROP TRIGGER stop");
    await device("PUT", { isKept: true });
    db.exec(
      "CREATE TRIGGER stop BEFORE UPDATE ON kura_keep BEGIN SELECT RAISE(ABORT, 'x'); END",
    );
    const cancel = await device("PUT", { isKept: false });
    expect([cancel.status, cancel.json.error?.messageId]).toEqual([
      500,
      "MSG-085",
    ]);
    expect((await device("GET")).json.isKept).toBe(true);
  });
});

describe("TC240 蔵が取りに来る（FN-073、IF-024）", () => {
  it("題・元の URL・内容の写し・一言を渡し、受け取りを返すと次は渡さない", async () => {
    await device("PUT", { isKept: true });
    await device("POST", { text: "ここ" });
    const { items } = await pending();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      isKept: true,
      content: { contentId: A1, kind: "news", url: sourceUrl },
      notes: [{ text: "ここ" }],
    });
    expect(items[0].content?.title).not.toBe("");
    expect(items[0].content?.materialMd).toContain("見出し:");
    // 受け取りを返すまでは、何度でも渡す。
    expect((await pending()).items).toEqual(items);
    expect(await taken(receipt(items))).toEqual({ status: 200, count: 1 });
    expect(await taken(receipt(items))).toEqual({ status: 200, count: 0 });
    expect((await pending()).items).toEqual([]);
  });

  it("後から足した一言は、同じ名前で渡る", async () => {
    await device("PUT", { isKept: true });
    const first = (await pending()).items;
    await taken(receipt(first));
    await device("POST", { text: "あとから" });
    const second = (await pending()).items;
    expect(second.map((item) => item.key)).toEqual([first[0].key]);
    expect(second[0].notes.map((note) => note.text)).toEqual(["あとから"]);
  });

  it("取りに来る前に取り消した物は渡さない。入れ直すと渡す", async () => {
    await device("PUT", { isKept: true });
    await device("PUT", { isKept: false });
    expect((await pending()).items).toEqual([]);
    await device("PUT", { isKept: true });
    expect((await pending()).items).toHaveLength(1);
  });

  it("取りに来た後の取り消しは、中身なしで伝える", async () => {
    await device("POST", { text: "ここ" });
    const { items } = await pending();
    await taken(receipt(items));
    await device("PUT", { isKept: false });
    const cancel = (await pending()).items;
    expect(cancel).toMatchObject([
      { key: items[0].key, isKept: false, content: null, notes: [] },
    ]);
  });

  it("渡してから受け取りが返るまでに取り消しても、取り消しは失われない", async () => {
    await device("PUT", { isKept: true });
    const { items } = await pending();
    await device("PUT", { isKept: false });
    // 受け取りが返る前でも、返った後でも、取り消しが渡る。
    expect((await pending()).items).toMatchObject([{ isKept: false }]);
    expect((await taken(receipt(items))).count).toBe(1);
    const cancel = (await pending()).items;
    expect(cancel).toMatchObject([{ isKept: false }]);
    await taken(receipt(cancel));
    expect((await pending()).items).toEqual([]);
  });

  it("渡していない版と形の違う受け取りは受けない。ほかの配信元は使えない", async () => {
    await device("PUT", { isKept: true });
    const [{ key }] = (await pending()).items;
    expect((await taken([{ key, revision: 9 }])).count).toBe(0);
    expect((await taken([{ key: "x", revision: 1 }])).status).toBe(400);
    expect((await taken([])).status).toBe(400);
    expect((await pending(KC)).status).toBe(401);
    expect((await taken([{ key, revision: 1 }], KC)).status).toBe(401);
  });

  it("/kura の書き残しとは別に渡り、互いに影響しない", async () => {
    const captures = createCaptures({ db, clock });
    captures.add("kura", "チャットから", null);
    await device("PUT", { isKept: true });
    await taken(receipt((await pending()).items));
    expect(captures.listPending("kura-capture")).toHaveLength(1);
  });
});
