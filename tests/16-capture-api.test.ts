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
import { listConversationCaptures } from "../src/app/api/_entry/memo-followup";
import { parseCaptureCommand } from "../src/contracts/capture";
import { createDeviceKeyVerifier } from "../src/server/auth/device-key";
import {
  createSenderKeys,
  SENDER_INTERFACES,
} from "../src/server/auth/sender-key";
import { createCaptures } from "../src/server/captures";
import { createChat } from "../src/server/chat";
import { type Database, openDatabase } from "../src/server/db/connection";
import {
  applyMigrations,
  MIGRATIONS_DIR,
  readMigrations,
} from "../src/server/db/migrations";
import { createMemoFollowups } from "../src/server/memo-followups";
import { createFakeClock } from "../src/server/shared/clock";
import { createLogger } from "../src/server/shared/logger";
import { formatMessage } from "../src/server/shared/messages";
import { createSecret, hashSecret } from "../src/server/shared/secret";
import { NOW, insertD1News, migrate } from "./fixtures/news";

// 16-capture の実装単位1〜2: チャットからの書き残し（CR-031）。
// 書き残しを残す `postCapture`（FN-043）、AI に渡す質問は書き残しのコマンドを断る（FN-015）、
// brain-harness が読む `listCapturesForSender` と受け取りを返す `markCapturesTaken`（FN-044、IF-013）。
// 受け入れ基準は DD-10 TC166〜TC169。/kura（CR-049）は TC236〜TC238。

const ORIGIN = "http://localhost:48401";

let dir: string;
let db: Database;
let K1: string;
let KC: string;
let KB: string;
let KU: string;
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
  KU = keys.issue("kura-capture").key;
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
    const items = (await readPending(KU)).json.items ?? [];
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
    const first = await readPending(KU);
    expect(first.status).toBe(200);
    const items = first.json.items ?? [];
    expect(items.map((item) => item.text)).toEqual([
      "一つ目",
      "二つ目",
      "三つ目",
    ]);
    const ids = items.map((item) => Number(item.captureId));

    clock.set("2026-12-01T09:00:00.000+09:00");
    expect(await taken({ captureIds: [ids[0], ids[1]] }, KU)).toEqual({
      status: 200,
      json: { takenCount: 2 },
    });
    expect(
      ((await readPending(KU)).json.items ?? []).map((item) => item.text),
    ).toEqual(["三つ目"]);
    expect(count("capture")).toBe(3);

    clock.set("2026-12-01T10:00:00.000+09:00");
    expect((await taken({ captureIds: [ids[0], 999] }, KU)).json).toEqual({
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
    expect(senders).toEqual(["brain-capture", "brain-harness", "kura-capture"]);
    expect(createSenderKeys({ db, clock }).verify(KC, "IF-013")).toBe(
      "brain-capture",
    );
    expect(createSenderKeys({ db, clock }).verify(KC, "IF-001")).toBeNull();
  });
});

describe("TC236 /kura を書き残しにする（FN-043、FN-044、FN-015。CR-049）", () => {
  it("/kura を読み分け、似た語はコマンドにしない", () => {
    expect(parseCaptureCommand(" /kura https://example.com 面白い ")).toEqual({
      kind: "kura",
      text: "https://example.com 面白い",
    });
    expect(parseCaptureCommand("/kura")).toEqual({ kind: "kura", text: "" });
    expect(parseCaptureCommand("/kuras 違う")).toBeNull();
  });

  it("内容を開いていてもいなくても残り、蔵に kura で渡り、メモの続きは作らない", async () => {
    expect((await capture({ kind: "kura", text: "内容なし" })).status).toBe(
      201,
    );
    const saved = await capture({
      kind: "kura",
      text: "動きがよい",
      target: { kind: "article", contentId: A1 },
    });
    expect(saved.status).toBe(201);
    expect(saved.json).toMatchObject({ kind: "kura", text: "動きがよい" });
    const items = (await readPending(KU)).json.items ?? [];
    expect(items.map((item) => [item.kind, item.text])).toEqual([
      ["kura", "内容なし"],
      ["kura", "動きがよい"],
    ]);
    expect(items[0].content).toBeNull();
    expect(items[1].content).toMatchObject({ contentId: A1 });
    expect(count("memo_followup")).toBe(0);
  });

  it("会話の中で残した /kura は、その会話を開き直したときに読める", async () => {
    const chat = createChat({ db, clock });
    const here = chat.createConversation(null).conversation.conversationId;
    const other = chat.createConversation(null).conversation.conversationId;
    const saved = await capture({
      kind: "kura",
      text: "会話の中",
      conversationId: here,
    });
    expect(saved.status).toBe(201);
    const readIn = async (conversationId: number) => {
      const response = await listConversationCaptures({
        deviceApi: deviceApi(),
        memoFollowups: createMemoFollowups({ db, clock }),
      })(
        new Request(
          `${ORIGIN}/api/app/conversations/${conversationId}/captures`,
          { headers: { cookie: `nexus_device=${K1}` } },
        ),
        { params: Promise.resolve({ conversationId: String(conversationId) }) },
      );
      expect(response.status).toBe(200);
      return ((await response.json()) as { items: Record<string, unknown>[] })
        .items;
    };
    const items = await readIn(here);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      captureId: saved.json.captureId,
      kind: "kura",
      text: "会話の中",
      followup: null,
    });
    expect(await readIn(other)).toEqual([]);
  });

  it("/kura で始まる質問は AI に渡さずに断る", async () => {
    const chat = createChat({ db, clock });
    const { conversationId } = chat.createConversation(null).conversation;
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
          body: JSON.stringify({ text: "/kura これは AI に渡さない" }),
        },
      ),
      { params: Promise.resolve({ conversationId: String(conversationId) }) },
    );
    expect(response.status).toBe(400);
    expect(count("message")).toBe(0);
    expect(count("ai_run")).toBe(0);
  });
});

describe("TC237 0016-capture-kura.sql（DD-03 5章。CR-049）", () => {
  const T = "2026-12-01T08:00:00.000+09:00";
  const all = readMigrations(MIGRATIONS_DIR);

  function old0015(name: string): Database {
    const old = openDatabase(join(dir, name));
    applyMigrations(
      old,
      all.filter((m) => m.version <= 15),
      clock,
    );
    return old;
  }

  it("0015 までの DB に当てても、番号、中身、メモの続きの参照、索引、最後の番号が変わらない", () => {
    const old = old0015("old.db");
    const contentId = insertD1News(old).A1;
    const conversationId = createChat({
      db: old,
      clock,
    }).createConversation({ kind: "article", contentId }).conversation
      .conversationId;
    const add = old.prepare(
      "INSERT INTO capture (capture_id, kind, body_text, content_id, content_copy_json, created_at, taken_at, conversation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    add.run(
      2,
      "memo",
      "一言\n2行目",
      contentId,
      '{"a":1}',
      T,
      T,
      conversationId,
    );
    add.run(5, "try", "試す", null, null, T, null, null);
    add.run(6, "neta", "面白い", contentId, "{}", T, null, conversationId);
    add.run(9, "try", "消す行", null, null, T, null, null);
    old
      .prepare(
        "INSERT INTO memo_followup (capture_id, state) VALUES (2, 'awaiting_candidates')",
      )
      .run();
    old.prepare("DELETE FROM capture WHERE capture_id = 9").run();
    const oldKey = createSenderKeys({ db: old, clock }).issue(
      "brain-capture",
    ).key;
    expect(() =>
      createSenderKeys({ db: old, clock }).issue("kura-capture"),
    ).toThrow();
    const noticeId = Number(
      old
        .prepare(
          "INSERT INTO content (kind, title, target_date, received_at) VALUES ('notice', '知らせ', '2026-12-01', ?)",
        )
        .run(T).lastInsertRowid,
    );
    old
      .prepare(
        "INSERT INTO notice (content_id, sender, slug, level, body_md, first_received_at) VALUES (?, 'brain-capture', 's1', 'alert', '本文', ?)",
      )
      .run(noticeId, T);
    const read = () => ({
      rows: old.prepare("SELECT * FROM capture ORDER BY capture_id").all(),
      followups: old.prepare("SELECT * FROM memo_followup").all(),
      sequence: old
        .prepare(
          "SELECT name, seq FROM sqlite_sequence WHERE name LIKE 'capture%'",
        )
        .all(),
      indexes: old
        .prepare(
          "SELECT name, sql FROM sqlite_schema WHERE type = 'index' AND tbl_name = 'capture' ORDER BY name",
        )
        .all(),
      references: old.prepare("PRAGMA foreign_key_list(memo_followup)").all(),
      columns: old.prepare("PRAGMA table_info(capture)").all(),
      keys: old.prepare("SELECT * FROM sender_key").all(),
      notices: old.prepare("SELECT * FROM notice").all(),
      noticeColumns: old.prepare("PRAGMA table_info(notice)").all(),
      noticeIndexes: old
        .prepare(
          "SELECT name, sql FROM sqlite_schema WHERE type = 'index' AND tbl_name = 'notice' ORDER BY name",
        )
        .all(),
    });
    const before = read();
    expect(before.rows).toHaveLength(3);
    expect(before.indexes).toHaveLength(2);
    expect(before.sequence).toEqual([{ name: "capture", seq: 9 }]);

    expect(applyMigrations(old, all, clock)).toContain(16);
    expect(read()).toEqual(before);
    expect(old.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    // 前からの鍵はそのまま使え、新しい配信元の鍵を作れる。
    const keys = createSenderKeys({ db: old, clock });
    expect(keys.verify(oldKey, "IF-013")).toBe("brain-capture");
    expect(keys.verify(keys.issue("kura-capture").key, "IF-013")).toBe(
      "kura-capture",
    );
    // 外部キーの検査は元に戻っていて、続きのあるメモは消せない。
    expect(() =>
      old.prepare("DELETE FROM capture WHERE capture_id = 2").run(),
    ).toThrow();
    // 次の番号は、消した 9 も使い回さない。知らない種類は入らない。
    const next = createCaptures({ db: old, clock }).add("kura", "蔵へ", null);
    expect(next.captureId).toBe(10);
    expect(() =>
      old
        .prepare(
          "INSERT INTO capture (kind, body_text, created_at) VALUES ('other', 'x', ?)",
        )
        .run(T),
    ).toThrow();
    old.close();
  });

  it("書き残しが1件も無くても、最後の番号を引き継ぐ", () => {
    const old = old0015("empty.db");
    old
      .prepare(
        "INSERT INTO capture (capture_id, kind, body_text, created_at) VALUES (7, 'try', 'x', ?)",
      )
      .run(T);
    old.prepare("DELETE FROM capture").run();
    applyMigrations(old, all, clock);
    expect(
      createCaptures({ db: old, clock }).add("kura", "x", null).captureId,
    ).toBe(8);
    old.close();
  });
});

describe("TC238 書き残しを配信元ごとに種類で分けて渡す（FN-044、IF-013、M12。CR-049）", () => {
  async function captureAll(): Promise<Record<string, number>> {
    const ids: Record<string, number> = {};
    for (const kind of ["neta", "memo", "kura", "try"]) {
      const saved = await capture({
        kind,
        text: `${kind} の文`,
        target: { kind: "article", contentId: A1 },
      });
      expect(saved.status).toBe(201);
      ids[kind] = Number(saved.json.captureId);
    }
    return ids;
  }
  const kindsFor = async (key: string) =>
    ((await readPending(key)).json.items ?? []).map((item) => item.kind);

  it("brain-capture には memo だけ、kura-capture には kura・try・neta だけを渡す", async () => {
    await captureAll();
    expect(await kindsFor(KC)).toEqual(["memo"]);
    expect(await kindsFor(KU)).toEqual(["neta", "kura", "try"]);
  });

  it("受け持ちでない種類の受け取りは、混ざっていても変えず、数えない", async () => {
    const ids = await captureAll();
    const all = { captureIds: Object.values(ids) };
    expect(await taken({ captureIds: [ids.memo] }, KU)).toEqual({
      status: 200,
      json: { takenCount: 0 },
    });
    expect((await taken(all, KU)).json).toEqual({ takenCount: 3 });
    expect(await kindsFor(KU)).toEqual([]);
    expect(await kindsFor(KC)).toEqual(["memo"]);
    expect((await taken(all, KC)).json).toEqual({ takenCount: 1 });
    expect(await kindsFor(KC)).toEqual([]);
  });

  it("片方に100件より多くたまっていても、もう片方に渡る", async () => {
    const add = db.prepare(
      "INSERT INTO capture (kind, body_text, created_at) VALUES ('kura', 'x', ?)",
    );
    for (let i = 0; i < 101; i += 1) add.run(NOW);
    await capture({
      kind: "memo",
      text: "一言",
      target: { kind: "article", contentId: A1 },
    });
    expect(await kindsFor(KC)).toEqual(["memo"]);
    expect(await kindsFor(KU)).toHaveLength(100);
  });

  it("kura-capture の鍵は、書き残しとアイコンから入れた物の受け取りと、知らせを送ることだけに使える", () => {
    const keys = createSenderKeys({ db, clock });
    const every = [...new Set(Object.values(SENDER_INTERFACES).flat())];
    expect(
      every.filter((used) => keys.verify(KU, used) !== null).sort(),
    ).toEqual(["IF-013", "IF-015", "IF-024"]);
  });
});
