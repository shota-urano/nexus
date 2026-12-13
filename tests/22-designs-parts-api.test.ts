import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDeviceApiContext } from "../src/app/api/_entry/device-api";
import {
  getDesignPartImage,
  listDesignParts,
  putDesignEntry,
  putDesignPart,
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

// 22-designs の実装単位7: パーツ図鑑（CR-045）。
// vogue が送る `putDesignPart`（FN-070、IF-023）、端末が読む `listDesignParts`、`getDesignPartImage`（FN-071）、
// マイグレーション 0014。受け入れ基準は DD-10 TC221〜TC223。

const ORIGIN = "http://localhost:48401";
const LATER = "2026-12-01T10:00:00.000+09:00";

let dir: string;
let db: Database;
let K1: string;
let KT: string;
let KS: string;
const clock = createFakeClock(NOW);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nexus-design-parts-"));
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

function example(entryKey: string, image: Buffer = JPEG, type = "image/jpeg") {
  return {
    entryKey,
    title: `Site ${entryKey}`,
    url: `https://${entryKey}.example/`,
    image: { type, base64: image.toString("base64") },
  };
}

function body(overrides: Record<string, unknown> = {}) {
  return {
    nameJa: "料金表",
    nameEn: "pricing table",
    description: "プランを 2〜4 列のカードで並べる",
    group: "section",
    order: 9,
    examples: [example("studio-a"), example("studio-b", WEBP, "image/webp")],
    ...overrides,
  };
}

async function put(partKey: string, payload: unknown, key = KT) {
  const response = await putDesignPart(senderContext())(
    new Request(`http://127.0.0.1:48400/api/designs/parts/${partKey}`, {
      method: "PUT",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: typeof payload === "string" ? payload : JSON.stringify(payload),
    }),
    { params: Promise.resolve({ partKey }) },
  );
  return {
    status: response.status,
    json: (await response.json()) as {
      partKey?: string;
      created?: boolean;
      error?: { messageId: string; message: string };
    },
  };
}

async function catalog() {
  const response = await listDesignParts(appContext())(
    new Request(`${ORIGIN}/api/app/designs/parts`, {
      headers: { cookie: `nexus_device=${K1}` },
    }),
  );
  return {
    status: response.status,
    json: (await response.json()) as {
      items: {
        partKey: string;
        nameJa: string;
        nameEn: string;
        description: string;
        group: string;
        order: number;
        updatedAt: string;
        examples: {
          position: number;
          entryKey: string;
          entryId: number | null;
          title: string;
          url: string;
        }[];
      }[];
    },
  };
}

async function image(partKey: string, position: string, cookie = true) {
  return getDesignPartImage(appContext())(
    new Request(
      `${ORIGIN}/api/app/designs/parts/${partKey}/examples/${position}/image`,
      { headers: cookie ? { cookie: `nexus_device=${K1}` } : {} },
    ),
    { params: Promise.resolve({ partKey, position }) },
  );
}

async function putEntry(entryKey: string) {
  const response = await putDesignEntry(senderContext())(
    new Request(`http://127.0.0.1:48400/api/designs/entries/${entryKey}`, {
      method: "PUT",
      headers: {
        authorization: `Bearer ${KT}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        source: "vogue",
        url: `https://${entryKey}.example/`,
        title: entryKey,
        kind: "site",
        tastes: [{ key: "saas-clean", name: "SaaS・クリーン" }],
        summary: "白い地",
        parts: [],
      }),
    }),
    { params: Promise.resolve({ entryKey }) },
  );
  return (await response.json()) as { entryId: number };
}

const count = (table: string) =>
  Number(
    (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n,
  );

describe("TC221 vogue がパーツ図鑑のパーツを送る（FN-070、IF-023）", () => {
  it("作ると 201、送り直すと 200 で、名前と説明と実例が全部置き換わる", async () => {
    const first = await put("pricing", body());
    expect(first).toEqual({
      status: 201,
      json: { partKey: "pricing", created: true },
    });
    expect(count("design_part_example")).toBe(2);

    clock.set(LATER);
    const again = await put(
      "pricing",
      body({
        nameJa: "料金の表",
        order: 8,
        examples: [example("studio-c")],
      }),
    );
    expect(again).toEqual({
      status: 200,
      json: { partKey: "pricing", created: false },
    });
    const list = await catalog();
    expect(list.json.items).toHaveLength(1);
    expect(list.json.items[0]).toMatchObject({
      partKey: "pricing",
      nameJa: "料金の表",
      order: 8,
      updatedAt: LATER,
    });
    expect(list.json.items[0].examples.map((e) => e.entryKey)).toEqual([
      "studio-c",
    ]);
    expect(count("design_part_example")).toBe(1);
  });

  it("vogue の名前（大文字の混じる stickyHeader）を受ける", async () => {
    expect((await put("stickyHeader", body())).status).toBe(201);
  });

  it("形が違えば 400（MSG-033 と外れた項目）で、何も残らない", async () => {
    const cases: [string, unknown, string][] = [
      ["Pricing", body(), "partKey"],
      ["pricing", "{", "body"],
      ["pricing", body({ group: "page" }), "group"],
      ["pricing", body({ nameJa: "" }), "nameJa"],
      ["pricing", body({ nameEn: "x".repeat(61) }), "nameEn"],
      ["pricing", body({ description: "x".repeat(201) }), "description"],
      ["pricing", body({ order: 1000 }), "order"],
      ["pricing", body({ examples: [] }), "examples"],
      [
        "pricing",
        body({
          examples: Array.from({ length: 7 }, (_, i) => example(`s${i}`)),
        }),
        "examples",
      ],
      [
        "pricing",
        body({ examples: [example("studio-a"), example("studio-a")] }),
        "examples",
      ],
      [
        "pricing",
        body({ examples: [{ ...example("studio-a"), url: "ftp://a/" }] }),
        "examples",
      ],
      [
        "pricing",
        body({ examples: [example("studio-a", WEBP, "image/jpeg")] }),
        "examples",
      ],
      [
        "pricing",
        body({
          examples: [
            {
              ...example("studio-a"),
              image: { type: "image/jpeg", base64: "@@@@" },
            },
          ],
        }),
        "examples",
      ],
      [
        "pricing",
        body({
          examples: [
            example(
              "studio-a",
              Buffer.concat([JPEG, Buffer.alloc(300 * 1024)]),
            ),
          ],
        }),
        "examples",
      ],
      ["pricing", { ...body(), extra: 1 }, "body"],
    ];
    for (const [key, payload, field] of cases) {
      const response = await put(key, payload);
      expect(response.status, `${key} ${field}`).toBe(400);
      expect(response.json.error?.messageId).toBe("MSG-033");
      expect(response.json.error?.message).toBe(
        MESSAGES["MSG-033"].text.replace("{項目}", field),
      );
    }
    expect(count("design_part")).toBe(0);
    expect(count("design_part_example")).toBe(0);
  });

  it("2.5 MiB を超える本文は 413、ほかの配信元の鍵は 401", async () => {
    const big = await put(
      "pricing",
      JSON.stringify({ ...body(), pad: "x".repeat(2560 * 1024) }),
    );
    expect(big.status).toBe(413);
    expect(big.json.error?.messageId).toBe("MSG-034");
    const other = await put("pricing", body(), KS);
    expect(other.status).toBe(401);
    expect(count("design_part")).toBe(0);
  });
});

describe("TC222 端末でパーツ図鑑を読む（FN-071）", () => {
  it("並びの順に返し、実例は送った順で、同じ件の名前の解析結果の番号を添える", async () => {
    const entry = await putEntry("studio-a");
    await put(
      "button",
      body({ nameJa: "ボタン", group: "element", order: 20 }),
    );
    await put("pricing", body());
    await put("header", body({ nameJa: "ヘッダー", order: 0 }));
    const list = await catalog();
    expect(list.status).toBe(200);
    expect(list.json.items.map((item) => item.partKey)).toEqual([
      "header",
      "pricing",
      "button",
    ]);
    expect(list.json.items[1].examples).toEqual([
      {
        position: 1,
        entryKey: "studio-a",
        entryId: entry.entryId,
        title: "Site studio-a",
        url: "https://studio-a.example/",
      },
      {
        position: 2,
        entryKey: "studio-b",
        entryId: null,
        title: "Site studio-b",
        url: "https://studio-b.example/",
      },
    ]);
    expect(list.json.items[2].group).toBe("element");
  });

  it("実例の画像を保存した種類と nosniff と private で返し、無いものは 404", async () => {
    await put("pricing", body());
    const jpeg = await image("pricing", "1");
    expect(jpeg.status).toBe(200);
    expect(jpeg.headers.get("content-type")).toBe("image/jpeg");
    expect(jpeg.headers.get("x-content-type-options")).toBe("nosniff");
    expect(jpeg.headers.get("cache-control")).toContain("private");
    expect(Buffer.from(await jpeg.arrayBuffer())).toEqual(JPEG);
    const webp = await image("pricing", "2");
    expect(webp.headers.get("content-type")).toBe("image/webp");
    for (const [key, position] of [
      ["pricing", "3"],
      ["pricing", "0"],
      ["pricing", "x"],
      ["pricing", "7"],
      ["missing", "1"],
      ["Bad%20key", "1"],
    ]) {
      expect((await image(key, position)).status, `${key} ${position}`).toBe(
        404,
      );
    }
  });

  it("0件なら空の並び、鍵が無ければ 401", async () => {
    expect((await catalog()).json).toEqual({ items: [] });
    const response = await listDesignParts(appContext())(
      new Request(`${ORIGIN}/api/app/designs/parts`),
    );
    expect(response.status).toBe(401);
    expect((await image("pricing", "1", false)).status).toBe(401);
  });
});

describe("TC223 0014-design-part.sql（DD-03 5章）", () => {
  it("0013 までの DB に当てると表ができ、検査制約が外れた行を断り、パーツを消すと実例も消える", () => {
    const other = openDatabase(join(dir, "old.db"));
    const all = readMigrations(MIGRATIONS_DIR);
    applyMigrations(
      other,
      all.filter((m) => m.version <= 13),
      clock,
    );
    expect(
      applyMigrations(
        other,
        all.filter((m) => m.version <= 14),
        clock,
      ),
    ).toEqual([14]);
    expect(
      other
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('design_part', 'design_part_example') ORDER BY name",
        )
        .all(),
    ).toEqual([{ name: "design_part" }, { name: "design_part_example" }]);

    const part = (key: string, group = "section", order = 0) =>
      other
        .prepare(
          `INSERT INTO design_part (part_key, name_ja, name_en, description, part_group, sort_order,
             received_at, updated_at) VALUES (?, 'n', 'n', 'd', ?, ?, ?, ?)`,
        )
        .run(key, group, order, NOW, NOW);
    const ex = (key: string, position: number, image: Uint8Array) =>
      other
        .prepare(
          `INSERT INTO design_part_example (part_key, position, entry_key, title, url, image_type, image)
           VALUES (?, ?, 'studio-a', 't', 'https://a.example/', 'image/jpeg', ?)`,
        )
        .run(key, position, image);
    expect(() => part("Hero")).toThrow();
    expect(() => part("he ro")).toThrow();
    expect(() => part("hero", "page")).toThrow();
    expect(() => part("hero", "section", 1000)).toThrow();
    part("stickyHeader");
    part("hero");
    expect(() => ex("hero", 7, new Uint8Array(1))).toThrow();
    expect(() => ex("hero", 1, new Uint8Array(301 * 1024))).toThrow();
    expect(() => ex("missing", 1, new Uint8Array(1))).toThrow();
    ex("hero", 1, new Uint8Array(1));
    expect(() => ex("hero", 2, new Uint8Array(1))).toThrow();
    other.prepare("DELETE FROM design_part WHERE part_key = 'hero'").run();
    expect(
      other.prepare("SELECT count(*) AS n FROM design_part_example").get(),
    ).toEqual({ n: 0 });
    expect(other.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    other.close();
  });
});
