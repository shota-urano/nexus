import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDeviceApiContext } from "../src/app/api/_entry/device-api";
import {
  getNotice,
  listNotices,
  postNotices,
} from "../src/app/api/_entry/notice";
import { createDeviceKeyVerifier } from "../src/server/auth/device-key";
import { createSenderKeys } from "../src/server/auth/sender-key";
import { type Database, openDatabase } from "../src/server/db/connection";
import { toSearchCondition } from "../src/server/contents";
import { createHomeView } from "../src/server/home";
import { kindChat } from "../src/server/kinds";
import { createNotices } from "../src/server/notices";
import {
  listInboxRows,
  searchContentRows,
  setContentRead,
} from "../src/server/repositories/content-state";
import { createFakeClock } from "../src/server/shared/clock";
import { createLogger } from "../src/server/shared/logger";
import { createSecret, hashSecret } from "../src/server/shared/secret";
import { NOW, migrate } from "./fixtures/news";

// 18-notice の実装単位1: 知らせの受け口（IF-015。FN-049）、一覧と中身（FN-050）、ホームの数（FN-020）、
// AI チャットに渡す内容（3章 P07）。CR-033。受け入れ基準は DD-10 TC177〜TC179。

const ORIGIN = "http://localhost:48401";
const SENDER = "http://127.0.0.1:48400";

let dir: string;
let db: Database;
let K1: string;
let KV: string;
let KC: string;
let KB: string;
const clock = createFakeClock(NOW);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nexus-notice-"));
  clock.set(NOW);
  db = openDatabase(join(dir, "nexus.db"));
  migrate(db);
  const keys = createSenderKeys({ db, clock });
  KV = keys.issue("vuln-watch").key;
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
const notices = () => createNotices({ db, clock });

async function send(body: unknown, key = KV) {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  const response = await postNotices({
    logger: logger(),
    senderKeys: createSenderKeys({ db, clock }),
    notices: notices(),
  })(
    new Request(`${SENDER}/api/notices`, {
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

function deviceContext() {
  return {
    deviceApi: createDeviceApiContext({
      clock,
      logger: logger(),
      origin: ORIGIN,
      deviceKeys: createDeviceKeyVerifier({ db, clock }),
    }),
    notices: notices(),
  };
}

async function list() {
  const response = await listNotices(deviceContext())(
    new Request(`${ORIGIN}/api/app/notices`, {
      headers: { cookie: `nexus_device=${K1}` },
    }),
  );
  return (await response.json()) as { items: Record<string, unknown>[] };
}

async function detail(contentId: number | string) {
  const response = await getNotice(deviceContext())(
    new Request(`${ORIGIN}/api/app/notices/${contentId}`, {
      headers: { cookie: `nexus_device=${K1}` },
    }),
    { params: Promise.resolve({ contentId: String(contentId) }) },
  );
  return {
    status: response.status,
    json: (await response.json()) as Record<string, unknown>,
  };
}

const count = (sql: string) =>
  Number((db.prepare(sql).get() as { n: number }).n);

const ALERT = {
  slug: "kev-cve-2026-0001",
  kind: "alert",
  severity: "critical",
  title: "要対応 CISA KEV CVE-2026-0001（Next.js）",
  bodyMd: "Next.js の脆弱性。\n\nhttps://example.com/kev",
  // cerebellum の汎用口の項目（読み捨てる）。
  payload: { x: 1 },
};
const READ = {
  slug: "jpcert-digest-20261201",
  kind: "read",
  title: "JPCERT/CC の新着 3件（使っているものの一覧に当たらないもの）",
};

describe("TC177 知らせを受け取って残す（FN-049。RD-03 R39〜R41）", () => {
  it("vuln-watch の alert と read を内容の種類 notice として残し、受け取りの記録と AI の実行は作らない", async () => {
    expect(await send({ items: [ALERT, READ] })).toEqual({
      status: 200,
      json: { created: 2, replaced: 0 },
    });
    expect(
      count("SELECT COUNT(*) AS n FROM content WHERE kind = 'notice'"),
    ).toBe(2);
    expect(count("SELECT COUNT(*) AS n FROM delivery")).toBe(0);
    expect(count("SELECT COUNT(*) AS n FROM ai_run")).toBe(0);
    const items = (await list()).items;
    expect(
      items.map((i) => [i.sender, i.level, i.severity, i.title, i.isNew]),
    ).toEqual([
      ["vuln-watch", "read", null, READ.title, true],
      ["vuln-watch", "alert", "critical", ALERT.title, true],
    ]);
    // Inbox と Explore にも出る（共通の仕組み。RD-03 R18）。
    expect(listInboxRows(db, null, 10).map((r) => r.kind)).toEqual([
      "notice",
      "notice",
    ]);
    expect(
      searchContentRows(db, toSearchCondition("next.js")!, null, 10),
    ).toHaveLength(1);
    expect(createHomeView({ db, clock }).getHome().noticeAlertCount).toBe(1);
  });

  it("同じ送り元の同じ slug は置き換え、内容ID と最初に届いた日時と既読を残す。別の送り元の同じ slug は別の知らせ", async () => {
    await send({ items: [ALERT] });
    const id = Number((await list()).items[0].contentId);
    setContentRead(db, id, true, NOW);
    expect(createHomeView({ db, clock }).getHome().noticeAlertCount).toBe(0);
    clock.set("2026-12-01T09:00:00.000+09:00");
    expect(
      await send({ items: [{ ...ALERT, title: "要対応 KEV（更新）" }] }),
    ).toEqual({ status: 200, json: { created: 0, replaced: 1 } });
    const after = await detail(id);
    expect(after.json).toMatchObject({
      contentId: id,
      title: "要対応 KEV（更新）",
      firstReceivedAt: NOW,
      receivedAt: "2026-12-01T09:00:00.000+09:00",
      state: { isRead: true },
    });
    expect(
      await send(
        { items: [{ ...ALERT, title: "書き残しの取り込みに失敗" }] },
        KC,
      ),
    ).toEqual({ status: 200, json: { created: 1, replaced: 0 } });
    expect((await list()).items).toHaveLength(2);
  });
});

describe("TC178 知らせの断り（FN-049。IF-015 の例外条件）", () => {
  it("別の鍵、形の違う本文、大きすぎる本文を断り、1件も残さない", async () => {
    expect((await send({ items: [ALERT] }, KB)).status).toBe(401);
    expect((await send({ items: [] })).json).toMatchObject({
      error: { code: "bad_request", messageId: "MSG-033" },
    });
    expect((await send({ items: [ALERT, ALERT] })).status).toBe(400);
    expect(
      (await send({ items: [READ, { ...ALERT, title: "改行\nあり" }] })).status,
    ).toBe(400);
    expect(
      (await send({ items: [{ ...ALERT, kind: "approve" }] })).status,
    ).toBe(400);
    expect(
      (await send({ items: [{ ...ALERT, severity: "urgent" }] })).status,
    ).toBe(400);
    expect((await send("{")).status).toBe(400);
    expect(
      (
        await send({
          items: [{ ...ALERT, bodyMd: "あ".repeat(400 * 1024) }],
        })
      ).status,
    ).toBe(413);
    expect(count("SELECT COUNT(*) AS n FROM notice")).toBe(0);
  });
});

describe("TC179 知らせの中身と AI に渡す内容（FN-050、3章 P07。案の Q-F3 の答え）", () => {
  it("中身を返し、無い番号は 404。AI チャットには送り元、重さ、見出し、本文を渡す", async () => {
    await send({ items: [ALERT] });
    const id = Number((await list()).items[0].contentId);
    expect((await detail(id)).json).toMatchObject({
      sender: "vuln-watch",
      level: "alert",
      bodyMd: ALERT.bodyMd,
      state: { isNew: true, isRead: false, isSaved: false },
    });
    expect((await detail(999)).status).toBe(404);
    expect((await detail("x")).status).toBe(404);
    const material = kindChat("notice").buildAnswerMaterial(db, id, {
      kind: "page",
      contentId: id,
    });
    expect(material).toContain(ALERT.title);
    expect(material).toContain("要対応");
    expect(material).toContain("危険度: 緊急");
    expect(material).toContain("https://example.com/kev");
  });
});
