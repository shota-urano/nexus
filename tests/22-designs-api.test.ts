import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDeviceApiContext } from "../src/app/api/_entry/device-api";
import {
  deleteDesignLink,
  listDesignLinks,
  listDesignLinksForSender,
  markDesignLinksAnalyzed,
  postDesignLink,
} from "../src/app/api/_entry/designs";
import { createDeviceKeyVerifier } from "../src/server/auth/device-key";
import { createSenderKeys } from "../src/server/auth/sender-key";
import { type Database, openDatabase } from "../src/server/db/connection";
import {
  MIGRATIONS_DIR,
  applyMigrations,
  readMigrations,
} from "../src/server/db/migrations";
import { createDesigns } from "../src/server/designs";
import { createFakeClock } from "../src/server/shared/clock";
import { createLogger } from "../src/server/shared/logger";
import { createSecret, hashSecret } from "../src/server/shared/secret";
import { NOW, migrate } from "./fixtures/news";

// 22-designs の実装単位1: デザインのリンク（CR-043）。
// 残す `postDesignLink`（FN-065）、一覧と削除 `listDesignLinks`、`deleteDesignLink`（FN-066）、
// vogue が読む `listDesignLinksForSender` と印を返す `markDesignLinksAnalyzed`（FN-067、IF-021）、
// マイグレーション 0012。受け入れ基準は DD-10 TC211〜TC214。

const ORIGIN = "http://localhost:48401";

let dir: string;
let db: Database;
let K1: string;
let KT: string;
let KS: string;
const clock = createFakeClock(NOW);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nexus-designs-"));
  clock.set(NOW);
  db = openDatabase(join(dir, "nexus.db"));
  migrate(db);
  const keys = createSenderKeys({ db, clock });
  KT = keys.issue("vogue").key;
  KS = keys.issue("sharpen").key;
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

function appContext() {
  return {
    deviceApi: createDeviceApiContext({
      clock,
      logger: logger(),
      origin: ORIGIN,
      deviceKeys: createDeviceKeyVerifier({ db, clock }),
    }),
    designs: createDesigns({ db, clock }),
  };
}

function senderContext() {
  return {
    logger: logger(),
    senderKeys: createSenderKeys({ db, clock }),
    designs: createDesigns({ db, clock }),
  };
}

const deviceHeaders = (options: { key?: boolean; origin?: string } = {}) => ({
  ...(options.key === false ? {} : { cookie: `nexus_device=${K1}` }),
  origin: options.origin ?? ORIGIN,
  "content-type": "application/json",
});

async function save(
  body: unknown,
  options: { key?: boolean; origin?: string } = {},
) {
  const response = await postDesignLink(appContext())(
    new Request(`${ORIGIN}/api/app/designs`, {
      method: "POST",
      headers: deviceHeaders(options),
      body: JSON.stringify(body),
    }),
  );
  return {
    status: response.status,
    json: (await response.json()) as {
      item?: Record<string, unknown>;
      duplicate?: boolean;
      error?: { messageId: string };
    },
  };
}

async function list() {
  const response = await listDesignLinks(appContext())(
    new Request(`${ORIGIN}/api/app/designs`, {
      headers: { cookie: `nexus_device=${K1}` },
    }),
  );
  return {
    status: response.status,
    items: ((await response.json()) as { items: Record<string, unknown>[] })
      .items,
  };
}

async function remove(designId: string) {
  const response = await deleteDesignLink(appContext())(
    new Request(`${ORIGIN}/api/app/designs/${designId}`, {
      method: "DELETE",
      headers: deviceHeaders(),
    }),
    { params: Promise.resolve({ designId }) },
  );
  return response.status;
}

async function readPending(key = KT) {
  const response = await listDesignLinksForSender(senderContext())(
    new Request("http://127.0.0.1:48400/api/designs", {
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

async function analyzed(body: unknown, key = KT) {
  const response = await markDesignLinksAnalyzed(senderContext())(
    new Request("http://127.0.0.1:48400/api/designs/analyzed", {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  return {
    status: response.status,
    json: (await response.json()) as {
      analyzedCount?: number;
      error?: { messageId: string; message: string };
    },
  };
}

const count = (table: string) =>
  Number(
    (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n,
  );

describe("TC211 デザインのリンクを残す（FN-065。RD-03 R60、R61）", () => {
  it("種類なしで残し、同じ URL は前のリンクを 200 で返す。gallery は別に残る", async () => {
    const first = await save({
      url: "https://www.example.com/a",
      note: " 色がいい ",
    });
    expect(first.status).toBe(201);
    expect(first.json.duplicate).toBe(false);
    expect(first.json.item).toEqual({
      designId: 1,
      url: "https://www.example.com/a",
      note: "色がいい",
      kind: null,
      createdAt: NOW,
      analyzedAt: null,
      detectedKind: null,
      resultNote: null,
      entryId: null,
    });

    const again = await save({
      url: "  https://www.example.com/a  ",
      note: "別のメモ",
      kind: "site",
    });
    expect(again.status).toBe(200);
    expect(again.json.duplicate).toBe(true);
    expect(again.json.item).toEqual(first.json.item);
    expect(count("design_link")).toBe(1);

    const gallery = await save({
      url: "HTTPS://gallery.example/list",
      kind: "gallery",
    });
    expect(gallery.status).toBe(201);
    expect(gallery.json.item?.kind).toBe("gallery");
    expect(gallery.json.item?.note).toBe("");
    expect(count("design_link")).toBe(2);
    // 内容（ENT-001）にしない。受け取りの記録と AI の実行も作らない（Q-160）。
    expect(count("content")).toBe(0);
    expect(count("delivery")).toBe(0);
    expect(count("ai_run")).toBe(0);
  });

  it("URL の形の違いは MSG-079、メモと種類の違いは MSG-019。鍵なしは 401、オリジンの違いは 403", async () => {
    for (const url of [
      "ftp://example.com/a",
      "",
      "   ",
      "https://example.com/a b",
      "https://example.com/a\nb",
      `https://example.com/${"a".repeat(2049 - "https://example.com/".length)}`,
      "example.com",
    ]) {
      const result = await save({ url });
      expect([url, result.status]).toEqual([url, 400]);
      expect(result.json.error?.messageId).toBe("MSG-079");
    }
    for (const body of [
      { url: "https://example.com/a", note: "あ".repeat(501) },
      { url: "https://example.com/a", kind: "photo" },
      { url: "https://example.com/a", extra: 1 },
      { note: "URL なし" },
      { url: 1 },
    ]) {
      const result = await save(body);
      expect(result.status).toBe(400);
      expect(result.json.error?.messageId).toBe("MSG-019");
    }
    // 2,048 文字ちょうどと 500 文字ちょうどは残る。
    const longest = `https://example.com/${"a".repeat(2048 - "https://example.com/".length)}`;
    expect((await save({ url: longest, note: "あ".repeat(500) })).status).toBe(
      201,
    );

    expect(
      (await save({ url: "https://x.example" }, { key: false })).status,
    ).toBe(401);
    expect(
      (
        await save(
          { url: "https://x.example" },
          { origin: "https://evil.example" },
        )
      ).status,
    ).toBe(403);
    expect(count("design_link")).toBe(1);
  });
});

describe("TC212 デザインのリンクの一覧と削除（FN-066）", () => {
  it("新しい順に出し、消すのは 204 で2回目も 204。数字でない番号は 404", async () => {
    for (const [time, url] of [
      ["2026-12-01T09:00:00.000+09:00", "https://a.example/"],
      ["2026-12-02T09:00:00.000+09:00", "https://b.example/"],
      ["2026-12-03T09:00:00.000+09:00", "https://c.example/"],
    ] as const) {
      clock.set(time);
      expect((await save({ url })).status).toBe(201);
    }
    const before = await list();
    expect(before.status).toBe(200);
    expect(before.items.map((item) => item.url)).toEqual([
      "https://c.example/",
      "https://b.example/",
      "https://a.example/",
    ]);

    expect(await remove("2")).toBe(204);
    expect(await remove("2")).toBe(204);
    expect(await remove("abc")).toBe(404);
    expect(await remove("0")).toBe(404);

    const after = await list();
    expect(after.items.map((item) => item.designId)).toEqual([3, 1]);
  });
});

describe("TC213 vogue への提供と解析済みの受信（FN-067、IF-021、M12）", () => {
  beforeEach(async () => {
    for (const url of [
      "https://a.example/",
      "https://b.example/",
      "https://c.example/",
    ]) {
      await save({ url, note: `${url} のメモ` });
    }
    expect(await remove("2")).toBe(204);
  });

  it("まだ解析していないリンクを古い順に渡し、印を入れた件数を返す", async () => {
    const pending = await readPending();
    expect(pending.status).toBe(200);
    expect(pending.json.items).toEqual([
      {
        designId: 1,
        url: "https://a.example/",
        note: "https://a.example/ のメモ",
        kind: null,
        createdAt: NOW,
      },
      {
        designId: 3,
        url: "https://c.example/",
        note: "https://c.example/ のメモ",
        kind: null,
        createdAt: NOW,
      },
    ]);

    clock.set("2026-12-11T10:00:00.000+09:00");
    const body = {
      items: [
        { designId: 1, kind: "components", resultNote: "余白が広い" },
        { designId: 2 },
        { designId: 99 },
      ],
    };
    expect(await analyzed(body)).toEqual({
      status: 200,
      json: { analyzedCount: 1 },
    });
    clock.set("2026-12-11T11:00:00.000+09:00");
    expect(
      await analyzed({
        items: [{ designId: 1, kind: "site", resultNote: "x" }],
      }),
    ).toEqual({ status: 200, json: { analyzedCount: 0 } });

    const next = await readPending();
    expect(next.json.items?.map((item) => item.designId)).toEqual([3]);

    const shown = await list();
    expect(shown.items.find((item) => item.designId === 1)).toMatchObject({
      analyzedAt: "2026-12-11T10:00:00.000+09:00",
      detectedKind: "components",
      resultNote: "余白が広い",
    });
    expect(count("delivery")).toBe(0);
    expect(count("ai_run")).toBe(0);
  });

  it("ほかの配信元の鍵と、vogue の鍵でほかの連携は通らない。形の違いは 400、大きすぎは 413", async () => {
    expect((await readPending(KS)).status).toBe(401);
    expect((await analyzed({ items: [{ designId: 1 }] }, KS)).status).toBe(401);
    expect(createSenderKeys({ db, clock }).verify(KT, "IF-001")).toBeNull();
    expect(createSenderKeys({ db, clock }).verify(KT, "IF-021")).toBe("vogue");

    for (const body of [
      { items: [] },
      { items: [{ designId: 1 }, { designId: 1 }] },
      { items: [{ designId: 1, kind: "photo" }] },
      { items: [{ designId: 1, resultNote: "あ".repeat(1001) }] },
      { items: [{ designId: 0 }] },
      { items: [{ designId: 1, extra: true }] },
      "{",
    ]) {
      const result = await analyzed(body);
      expect(result.status).toBe(400);
      expect(result.json.error?.messageId).toBe("MSG-033");
      expect(result.json.error?.message).toContain("items");
    }
    const tooLarge = await analyzed(
      JSON.stringify({
        items: [{ designId: 1, resultNote: "a".repeat(70000) }],
      }),
    );
    expect(tooLarge.status).toBe(413);
    expect((await readPending()).json.items).toHaveLength(2);
  });
});

describe("TC214 0012-design-link.sql と配信元 vogue（DD-03 5章、FN-024）", () => {
  it("0011 までの DB に当てても6つの鍵が残り、vogue の鍵を作れる", () => {
    const other = openDatabase(join(dir, "old.db"));
    const all = readMigrations(MIGRATIONS_DIR);
    applyMigrations(
      other,
      all.filter((m) => m.version <= 11),
      clock,
    );
    const keys = createSenderKeys({ db: other, clock });
    const issued = (
      [
        ["brain-harness", "IF-001"],
        ["sharpen", "IF-002"],
        ["brain-research", "IF-005"],
        ["brain-capture", "IF-013"],
        ["vuln-watch", "IF-015"],
        ["se", "IF-015"],
      ] as const
    ).map(([sender, used]) => ({ sender, used, key: keys.issue(sender).key }));
    expect(() => keys.issue("vogue")).toThrow();

    expect(applyMigrations(other, all, clock)).toContain(12);
    const after = createSenderKeys({ db: other, clock });
    for (const { sender, used, key } of issued) {
      expect(after.verify(key, used)).toBe(sender);
    }
    const KV = after.issue("vogue").key;
    expect(after.verify(KV, "IF-021")).toBe("vogue");
    expect(
      other
        .prepare(
          "SELECT name FROM sqlite_master WHERE name IN ('design_link', 'design_link_pending_ix') ORDER BY name",
        )
        .all(),
    ).toEqual([{ name: "design_link" }, { name: "design_link_pending_ix" }]);
    expect(other.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    other.close();
  });

  it("表の検査制約が URL の形と解析の組を守る", () => {
    const insert = (url: string, extra = "") =>
      db.exec(
        `INSERT INTO design_link (url, created_at${extra === "" ? "" : ", detected_kind"}) VALUES ('${url}', '${NOW}'${extra})`,
      );
    expect(() => insert("ftp://a.example")).toThrow();
    expect(() => insert("https://a.example/x y")).toThrow();
    expect(() => insert("https://a.example/", ", 'site'")).toThrow();
    insert("HTTP://a.example/");
    expect(count("design_link")).toBe(1);
  });
});
