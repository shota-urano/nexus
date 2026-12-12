import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDeviceApiContext } from "../src/app/api/_entry/device-api";
import {
  deleteDesignLink,
  getDesignEntry,
  getDesignEntryScreenshot,
  listDesignEntries,
  listDesignLinks,
  postDesignLink,
  putDesignEntry,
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
import { MESSAGES } from "../src/server/shared/messages";
import { createSecret, hashSecret } from "../src/server/shared/secret";
import { NOW, migrate } from "./fixtures/news";

// 22-designs の実装単位4: デザインの解析結果（CR-044）。
// vogue が送る `putDesignEntry`（FN-068、IF-022）、端末が読む `listDesignEntries`、`getDesignEntry`、
// `getDesignEntryScreenshot`（FN-069）、リンクを消すと解析結果も消えること（FN-066）、
// マイグレーション 0013。受け入れ基準は DD-10 TC216〜TC218。

const ORIGIN = "http://localhost:48401";

let dir: string;
let db: Database;
let K1: string;
let KT: string;
let KS: string;
const clock = createFakeClock(NOW);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nexus-design-entries-"));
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

const deviceCookie = () => ({ cookie: `nexus_device=${K1}` });

// 小さな JPEG と WebP の中身（先頭の印だけ合っていればよい）。
const JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9,
]);
const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.from([0x10, 0, 0, 0]),
  Buffer.from("WEBPVP8 "),
  Buffer.alloc(8),
]);

function body(overrides: Record<string, unknown> = {}) {
  return {
    source: "vogue",
    url: "https://studio-a.example/",
    title: "Studio A",
    kind: "site",
    tastes: [{ key: "noir-cinema", name: "ノワール・シネマ" }],
    summary: "黒い地に大きな写真を置く",
    parts: [
      { name: "ヒーロー", note: "全面の写真" },
      { name: "ナビゲーション" },
    ],
    ...overrides,
  };
}

async function put(entryKey: string, payload: unknown, key = KT) {
  const response = await putDesignEntry(senderContext())(
    new Request(`http://127.0.0.1:48400/api/designs/entries/${entryKey}`, {
      method: "PUT",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: typeof payload === "string" ? payload : JSON.stringify(payload),
    }),
    { params: Promise.resolve({ entryKey }) },
  );
  return {
    status: response.status,
    json: (await response.json()) as {
      entryId?: number;
      created?: boolean;
      error?: { messageId: string; message: string };
    },
  };
}

async function entries() {
  const response = await listDesignEntries(appContext())(
    new Request(`${ORIGIN}/api/app/designs/entries`, {
      headers: deviceCookie(),
    }),
  );
  return {
    status: response.status,
    json: (await response.json()) as {
      items: Record<string, unknown>[];
      tastes: { key: string; name: string; count: number }[];
    },
  };
}

async function detail(entryId: string) {
  const response = await getDesignEntry(appContext())(
    new Request(`${ORIGIN}/api/app/designs/entries/${entryId}`, {
      headers: deviceCookie(),
    }),
    { params: Promise.resolve({ entryId }) },
  );
  return {
    status: response.status,
    json: (await response.json()) as Record<string, unknown>,
  };
}

async function screenshot(entryId: string) {
  return getDesignEntryScreenshot(appContext())(
    new Request(`${ORIGIN}/api/app/designs/entries/${entryId}/screenshot`, {
      headers: deviceCookie(),
    }),
    { params: Promise.resolve({ entryId }) },
  );
}

async function saveLink(url: string, note = "") {
  const response = await postDesignLink(appContext())(
    new Request(`${ORIGIN}/api/app/designs`, {
      method: "POST",
      headers: {
        ...deviceCookie(),
        origin: ORIGIN,
        "content-type": "application/json",
      },
      body: JSON.stringify({ url, note }),
    }),
  );
  return ((await response.json()) as { item: { designId: number } }).item
    .designId;
}

async function links() {
  const response = await listDesignLinks(appContext())(
    new Request(`${ORIGIN}/api/app/designs`, { headers: deviceCookie() }),
  );
  return ((await response.json()) as { items: Record<string, unknown>[] })
    .items;
}

async function removeLink(designId: number) {
  const response = await deleteDesignLink(appContext())(
    new Request(`${ORIGIN}/api/app/designs/${designId}`, {
      method: "DELETE",
      headers: { ...deviceCookie(), origin: ORIGIN },
    }),
    { params: Promise.resolve({ designId: String(designId) }) },
  );
  return response.status;
}

const count = (table: string) =>
  Number(
    (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n,
  );

describe("TC216 解析結果の受信 putDesignEntry（IF-022、FN-068、C18）", () => {
  it("作るか置き換え、本人のリンクを解析済みにする", async () => {
    const designId = await saveLink("https://mine.example/x", "色がいい");

    clock.set("2026-12-11T10:00:00.000+09:00");
    const mine = await put(
      `nexus-${designId}`,
      body({
        source: "nexus",
        designId,
        url: "https://mine.example/x",
        title: "Mine",
        kind: "gallery",
        summary: "カードが整っている",
      }),
    );
    expect(mine).toEqual({
      status: 201,
      json: { entryId: expect.any(Number), created: true },
    });

    clock.set("2026-12-11T11:00:00.000+09:00");
    const first = await put(
      "studio-a",
      body({
        screenshot: { type: "image/jpeg", base64: JPEG.toString("base64") },
      }),
    );
    expect(first.status).toBe(201);
    expect(first.json.created).toBe(true);
    expect(
      Buffer.from(
        await (await screenshot(String(first.json.entryId))).arrayBuffer(),
      ),
    ).toEqual(JPEG);

    clock.set("2026-12-11T12:00:00.000+09:00");
    const again = await put(
      "studio-a",
      body({
        title: "Studio A 2",
        tastes: [{ key: "swiss-grid", name: "スイスの格子" }],
      }),
    );
    expect(again).toEqual({
      status: 200,
      json: { entryId: first.json.entryId, created: false },
    });
    expect(count("design_entry")).toBe(2);

    const listed = await entries();
    expect(listed.status).toBe(200);
    expect(listed.json.items[0]).toEqual({
      entryId: first.json.entryId,
      source: "vogue",
      designId: null,
      url: "https://studio-a.example/",
      title: "Studio A 2",
      kind: "site",
      tastes: [{ key: "swiss-grid", name: "スイスの格子" }],
      hasScreenshot: false,
      receivedAt: "2026-12-11T11:00:00.000+09:00",
      updatedAt: "2026-12-11T12:00:00.000+09:00",
    });
    expect((await screenshot(String(first.json.entryId))).status).toBe(404);

    const [link] = await links();
    expect(link).toMatchObject({
      designId,
      note: "色がいい",
      kind: null,
      analyzedAt: "2026-12-11T10:00:00.000+09:00",
      detectedKind: "gallery",
      resultNote: "カードが整っている",
      entryId: mine.json.entryId,
    });

    // 送り直しは解析した日時を変えず、種類と特徴を置き換える。
    clock.set("2026-12-11T13:00:00.000+09:00");
    await put(
      `nexus-${designId}`,
      body({
        source: "nexus",
        designId,
        kind: "components",
        summary: "部品が多い",
      }),
    );
    expect((await links())[0]).toMatchObject({
      analyzedAt: "2026-12-11T10:00:00.000+09:00",
      detectedKind: "components",
      resultNote: "部品が多い",
    });
    expect(count("delivery")).toBe(0);
    expect(count("ai_run")).toBe(0);
  });

  it("形の違い、無いリンク、大きすぎ、別の鍵を断り、何も残さない", async () => {
    const designId = await saveLink("https://mine.example/x");
    const bad: [string, unknown, string][] = [
      ["nexus-9", body(), "entryKey"],
      ["Bad Key", body(), "entryKey"],
      [`nexus-${designId}`, body({ source: "nexus" }), "designId"],
      ["nexus-99", body({ source: "nexus", designId }), "entryKey"],
      ["studio-a", body({ designId }), "designId"],
      ["studio-a", body({ kind: "page" }), "kind"],
      ["studio-a", body({ url: "ftp://x.example" }), "url"],
      ["studio-a", body({ title: "" }), "title"],
      ["studio-a", body({ tastes: [] }), "tastes"],
      [
        "studio-a",
        body({
          tastes: Array.from({ length: 11 }, (_, i) => ({
            key: `t${i}`,
            name: `T${i}`,
          })),
        }),
        "tastes",
      ],
      [
        "studio-a",
        body({
          tastes: [
            { key: "a", name: "A" },
            { key: "a", name: "B" },
          ],
        }),
        "tastes",
      ],
      ["studio-a", body({ tastes: [{ key: "Noir", name: "x" }] }), "tastes"],
      ["studio-a", body({ summary: "あ".repeat(401) }), "summary"],
      [
        "studio-a",
        body({
          parts: Array.from({ length: 31 }, (_, i) => ({ name: `p${i}` })),
        }),
        "parts",
      ],
      ["studio-a", body({ extra: 1 }), "body"],
      [
        "studio-a",
        body({ screenshot: { type: "image/jpeg", base64: "@@@" } }),
        "screenshot",
      ],
      [
        "studio-a",
        body({
          screenshot: { type: "image/jpeg", base64: WEBP.toString("base64") },
        }),
        "screenshot",
      ],
      [
        "studio-a",
        body({
          screenshot: {
            type: "image/jpeg",
            base64: Buffer.concat([JPEG, Buffer.alloc(300 * 1024)]).toString(
              "base64",
            ),
          },
        }),
        "screenshot",
      ],
      ["studio-a", "{", "body"],
    ];
    for (const [key, payload, field] of bad) {
      const result = await put(key, payload);
      expect([key, field, result.status]).toEqual([key, field, 400]);
      expect(result.json.error?.messageId).toBe("MSG-033");
      if (field !== "body") {
        expect(result.json.error?.message).toContain(field);
      }
    }

    const missing = await put(
      "nexus-99",
      body({ source: "nexus", designId: 99 }),
    );
    expect(missing.status).toBe(404);
    expect(missing.json.error?.messageId).toBe("MSG-082");
    expect(missing.json.error?.message).toBe(
      MESSAGES["MSG-082"].text.replace("{番号}", "99"),
    );

    const tooLarge = await put(
      "studio-a",
      body({ summary: "a".repeat(600 * 1024) }),
    );
    expect(tooLarge.status).toBe(413);
    expect((await put("studio-a", body(), KS)).status).toBe(401);
    expect(count("design_entry")).toBe(0);
    expect((await links())[0]).toMatchObject({ analyzedAt: null });

    // WebP は通る。
    const webp = await put(
      "studio-b",
      body({
        screenshot: { type: "image/webp", base64: WEBP.toString("base64") },
      }),
    );
    expect(webp.status).toBe(201);
  });
});

describe("TC217 解析結果の一覧、詳細、画像と、リンクを消すとき（FN-069、FN-066）", () => {
  it("新しい順とテイストの数、詳細、画像、一緒に消す", async () => {
    const designId = await saveLink("https://mine.example/x", "余白の参考");
    clock.set("2026-12-11T10:00:00.000+09:00");
    const mine = await put(
      `nexus-${designId}`,
      body({
        source: "nexus",
        designId,
        tastes: [
          { key: "noir-cinema", name: "ノワール" },
          { key: "swiss-grid", name: "スイスの格子" },
        ],
        screenshot: { type: "image/webp", base64: WEBP.toString("base64") },
      }),
    );
    clock.set("2026-12-11T11:00:00.000+09:00");
    const a = await put("studio-a", body());
    clock.set("2026-12-11T12:00:00.000+09:00");
    const b = await put(
      "studio-b",
      body({ tastes: [{ key: "swiss-grid", name: "スイス・グリッド" }] }),
    );

    const listed = await entries();
    expect(listed.json.items.map((item) => item.entryId)).toEqual([
      b.json.entryId,
      a.json.entryId,
      mine.json.entryId,
    ]);
    expect(listed.json.tastes).toEqual([
      { key: "noir-cinema", name: "ノワール・シネマ", count: 2 },
      { key: "swiss-grid", name: "スイス・グリッド", count: 2 },
    ]);

    const own = await detail(String(mine.json.entryId));
    expect(own.status).toBe(200);
    expect(own.json).toMatchObject({
      source: "nexus",
      designId,
      summary: "黒い地に大きな写真を置く",
      parts: [
        { name: "ヒーロー", note: "全面の写真" },
        { name: "ナビゲーション" },
      ],
      note: "余白の参考",
      hasScreenshot: true,
    });
    expect((await detail(String(a.json.entryId))).json.note).toBeNull();

    const image = await screenshot(String(mine.json.entryId));
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/webp");
    expect(image.headers.get("x-content-type-options")).toBe("nosniff");
    expect(image.headers.get("cache-control")).toContain("private");
    expect(Buffer.from(await image.arrayBuffer())).toEqual(WEBP);

    for (const id of ["999", "abc", "0"]) {
      expect((await detail(id)).status).toBe(404);
      expect((await screenshot(id)).status).toBe(404);
    }
    expect((await screenshot(String(a.json.entryId))).status).toBe(404);

    expect(await removeLink(designId)).toBe(204);
    const after = await entries();
    expect(after.json.items.map((item) => item.entryId)).toEqual([
      b.json.entryId,
      a.json.entryId,
    ]);
    expect((await detail(String(mine.json.entryId))).status).toBe(404);
    // 消した後に本人のリンクの分を送っても、無いリンクとして断る。
    expect(
      (await put(`nexus-${designId}`, body({ source: "nexus", designId })))
        .status,
    ).toBe(404);
  });

  it("鍵が無ければ 401", async () => {
    const response = await listDesignEntries(appContext())(
      new Request(`${ORIGIN}/api/app/designs/entries`),
    );
    expect(response.status).toBe(401);
  });
});

describe("TC218 0013-design-entry.sql（DD-03 5章）", () => {
  it("0012 までの DB に当てると表と索引ができ、検査制約が外れた行を断る", () => {
    const other = openDatabase(join(dir, "old.db"));
    const all = readMigrations(MIGRATIONS_DIR);
    applyMigrations(
      other,
      all.filter((m) => m.version <= 12),
      clock,
    );
    other
      .prepare(
        "INSERT INTO design_link (url, created_at) VALUES ('https://a.example/', ?)",
      )
      .run(NOW);
    expect(
      applyMigrations(
        other,
        all.filter((m) => m.version <= 13),
        clock,
      ),
    ).toEqual([13]);
    expect(
      other
        .prepare(
          "SELECT name FROM sqlite_master WHERE name IN ('design_entry', 'design_entry_received_ix') ORDER BY name",
        )
        .all(),
    ).toEqual([{ name: "design_entry" }, { name: "design_entry_received_ix" }]);

    const insert = (values: {
      key: string;
      source: string;
      designId: number | null;
      type?: string | null;
      image?: Uint8Array | null;
    }) =>
      other
        .prepare(
          `INSERT INTO design_entry (entry_key, source, design_id, url, title, kind, tastes_json,
             summary, parts_json, received_at, updated_at, screenshot_type, screenshot)
           VALUES (?, ?, ?, 'https://a.example/', 't', 'site', '[{"key":"a","name":"A"}]', 's', '[]', ?, ?, ?, ?)`,
        )
        .run(
          values.key,
          values.source,
          values.designId,
          NOW,
          NOW,
          values.type ?? null,
          values.image ?? null,
        );
    expect(() =>
      insert({ key: "nexus-1", source: "nexus", designId: null }),
    ).toThrow();
    expect(() =>
      insert({ key: "nexus-2", source: "nexus", designId: 1 }),
    ).toThrow();
    expect(() =>
      insert({ key: "nexus-1", source: "vogue", designId: null }),
    ).toThrow();
    expect(() =>
      insert({ key: "a", source: "vogue", designId: null, type: "image/jpeg" }),
    ).toThrow();
    expect(() =>
      insert({
        key: "a",
        source: "vogue",
        designId: null,
        type: "image/jpeg",
        image: new Uint8Array(301 * 1024),
      }),
    ).toThrow();
    expect(() =>
      insert({ key: "A-b", source: "vogue", designId: null }),
    ).toThrow();
    insert({ key: "nexus-1", source: "nexus", designId: 1 });
    insert({
      key: "studio.a_b-c",
      source: "vogue",
      designId: null,
      type: "image/webp",
      image: new Uint8Array(10),
    });
    expect(other.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    other.close();
  });
});
