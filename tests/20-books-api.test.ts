import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  getBooksList,
  getBooksSelections,
  listBooksMonths,
  postBooksList,
  setBookSelection,
} from "../src/app/api/_entry/books";
import { createDeviceApiContext } from "../src/app/api/_entry/device-api";
import { createDeviceKeyVerifier } from "../src/server/auth/device-key";
import { createSenderKeys } from "../src/server/auth/sender-key";
import { createBooks } from "../src/server/books";
import { toSearchCondition } from "../src/server/contents";
import { type Database, openDatabase } from "../src/server/db/connection";
import { createHomeView } from "../src/server/home";
import { kindChat } from "../src/server/kinds";
import {
  listInboxRows,
  searchContentRows,
} from "../src/server/repositories/content-state";
import { countNewAndUnread } from "../src/server/repositories/home";
import { createFakeClock } from "../src/server/shared/clock";
import { createLogger } from "../src/server/shared/logger";
import { MESSAGES } from "../src/server/shared/messages";
import { createSecret, hashSecret } from "../src/server/shared/secret";
import { NOW, migrate } from "./fixtures/news";

// 20-books の実装単位1: 教材の候補の受け取り（IF-017。FN-057）、月の一覧と中身と選択（FN-058）、
// sharpen が読む選択（IF-018。FN-059）、Inbox と新着・未読の数から外すこと、検索、ホームの数、
// AI チャットに渡す内容（3章 P07）。CR-036。受け入れ基準は DD-10 TC193〜TC197。

const ORIGIN = "http://localhost:48401";
const SENDER = "http://127.0.0.1:48400";

let dir: string;
let db: Database;
let K1: string;
let KS: string;
let KB: string;
const clock = createFakeClock(NOW);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nexus-books-"));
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
const books = () => createBooks({ db, clock });
const senderContext = () => ({
  logger: logger(),
  senderKeys: createSenderKeys({ db, clock }),
  books: books(),
});

function candidate(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    title: `書名 ${id}`,
    author: "著者",
    year: 2011,
    kind: "book",
    reasonMd: `理由 ${id}。限定合理性を学ぶ`,
    score: 82.5,
    url: `https://example.com/${id}`,
    ...extra,
  };
}

// 2026-12: Essence のまとまりに2件（e1、e2）、English に1件（n1）。English を先に送る。
function december(candidates?: { essence?: unknown[]; english?: unknown[] }) {
  return {
    month: "2026-12",
    groups: [
      {
        lane: "en",
        theme: "現在形の使い方",
        candidates: candidates?.english ?? [candidate("n1")],
      },
      {
        lane: "liberal",
        theme: "行動経済学",
        candidates: candidates?.essence ?? [
          candidate("e1"),
          candidate("e2", { author: undefined, year: undefined }),
        ],
      },
    ],
  };
}

async function send(body: unknown, key = KS) {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  const response = await postBooksList(senderContext())(
    new Request(`${SENDER}/api/books`, {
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

async function selections(month: string, key = KS) {
  const response = await getBooksSelections(senderContext())(
    new Request(`${SENDER}/api/books/${month}/selections`, {
      headers: { authorization: `Bearer ${key}` },
    }),
    { params: Promise.resolve({ month }) },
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
    books: books(),
  };
}

async function months() {
  const response = await listBooksMonths(deviceContext())(
    new Request(`${ORIGIN}/api/app/books`, {
      headers: { cookie: `nexus_device=${K1}` },
    }),
  );
  return (await response.json()) as { items: Record<string, unknown>[] };
}

async function detail(contentId: number | string) {
  const response = await getBooksList(deviceContext())(
    new Request(`${ORIGIN}/api/app/books/${contentId}`, {
      headers: { cookie: `nexus_device=${K1}` },
    }),
    { params: Promise.resolve({ contentId: String(contentId) }) },
  );
  return {
    status: response.status,
    json: (await response.json()) as {
      groups: {
        lane: string;
        theme: string;
        candidates: Record<string, unknown>[];
      }[];
    } & Record<string, unknown>,
  };
}

async function select(
  contentId: number | string,
  candidateId: string,
  body: unknown,
  origin: string | null = ORIGIN,
) {
  const headers: Record<string, string> = {
    cookie: `nexus_device=${K1}`,
    "content-type": "application/json",
  };
  if (origin !== null) headers.origin = origin;
  const response = await setBookSelection(deviceContext())(
    new Request(
      `${ORIGIN}/api/app/books/${contentId}/candidates/${candidateId}/selection`,
      { method: "PUT", headers, body: JSON.stringify(body) },
    ),
    {
      params: Promise.resolve({
        contentId: String(contentId),
        candidateId,
      }),
    },
  );
  return {
    status: response.status,
    json: (await response.json()) as Record<string, unknown>,
  };
}

const count = (sql: string) =>
  Number(db.prepare(`SELECT COUNT(*) AS n FROM ${sql}`).get()?.n);
const messageId = (json: Record<string, unknown>) =>
  (json.error as { messageId: string }).messageId;
const errorText = (json: Record<string, unknown>) =>
  (json.error as { message: string }).message;

describe("TC193 教材の候補の受け取り（FN-057、RD-03 R50）", () => {
  it("一覧を内容の種類 books で残し、同じ月の送り直しは置き換えて同じ候補の選択を残す", async () => {
    const first = await send(december());
    expect(first.status).toBe(200);
    expect(first.json).toMatchObject({ created: true, candidates: 3 });
    const contentId = Number(first.json.contentId);
    expect(
      db
        .prepare(
          "SELECT kind, title, target_date FROM content WHERE content_id = ?",
        )
        .get(contentId),
    ).toEqual({
      kind: "books",
      title: "Books 2026年12月",
      target_date: "2026-12-01",
    });
    expect(count("delivery")).toBe(0);
    expect(count("ai_run")).toBe(0);

    // e2 に「読む」を付けてから、e1 を消し e3 を足して送り直す。
    clock.set("2026-12-02T08:00:00.000+09:00");
    expect((await select(contentId, "e2", { selection: "read" })).status).toBe(
      200,
    );
    const again = await send(
      december({ essence: [candidate("e2"), candidate("e3")] }),
    );
    expect(again.json).toMatchObject({
      contentId,
      created: false,
      candidates: 3,
    });
    const rows = db
      .prepare(
        "SELECT candidate_key, selection, selected_at FROM books_candidate WHERE content_id = ? ORDER BY position",
      )
      .all(contentId);
    expect(rows).toEqual([
      { candidate_key: "n1", selection: "undecided", selected_at: null },
      {
        candidate_key: "e2",
        selection: "read",
        selected_at: "2026-12-02T08:00:00.000+09:00",
      },
      { candidate_key: "e3", selection: "undecided", selected_at: null },
    ]);

    // 別の月は別の一覧になる。
    const november = await send({ ...december(), month: "2026-11" });
    expect(november.json).toMatchObject({ created: true });
    expect(count("books_list")).toBe(2);
  });
});

describe("TC194 教材の候補の受け取りの断り（FN-057 手順 1〜2、IF-017）", () => {
  it("別の鍵、形の違う本文、大きすぎる本文は断り、1件も残さない", async () => {
    const wrongKey = await send(december(), KB);
    expect(wrongKey.status).toBe(401);
    expect(messageId(wrongKey.json)).toBe("MSG-032");

    const base = december();
    const group = base.groups[1];
    const cases: [unknown, string][] = [
      [{ ...base, month: "2026-13" }, "month"],
      [{ ...base, groups: [] }, "groups"],
      [{ ...base, groups: [{ ...group, lane: "ja" }] }, "lane"],
      [
        {
          ...base,
          groups: [{ ...group, candidates: [candidate("x"), candidate("x")] }],
        },
        "id",
      ],
      [
        {
          ...base,
          groups: [
            { ...group, candidates: [candidate("x", { kind: "video" })] },
          ],
        },
        "kind",
      ],
      [
        {
          ...base,
          groups: [
            { ...group, candidates: [candidate("x", { url: "ftp://a" })] },
          ],
        },
        "url",
      ],
      [
        {
          ...base,
          groups: [{ ...group, candidates: [candidate("x", { score: 101 })] }],
        },
        "score",
      ],
      [
        {
          ...base,
          groups: [{ ...group, candidates: [candidate("x", { year: 999 })] }],
        },
        "year",
      ],
      [
        {
          ...base,
          groups: [0, 1].map((g) => ({
            ...group,
            candidates: Array.from({ length: 31 }, (_, i) =>
              candidate(`g${g}-${i}`),
            ),
          })),
        },
        "candidates",
      ],
    ];
    for (const [body, field] of cases) {
      const result = await send(body);
      expect(result.status, field).toBe(400);
      expect(messageId(result.json)).toBe("MSG-033");
      expect(errorText(result.json), field).toContain(field);
    }

    const big = await send({
      ...base,
      note: "x".repeat(256 * 1024),
    });
    expect(big.status).toBe(413);
    expect(messageId(big.json)).toBe("MSG-034");
    expect(count("books_list")).toBe(0);
    expect(count("content")).toBe(0);
  });
});

describe("TC195 Books の表示と選択（FN-058）", () => {
  it("月の一覧と中身を返し、選択を付け替え、無いものと形の違いとオリジンの違いを断る", async () => {
    const dec = Number((await send(december())).json.contentId);
    clock.set("2026-12-01T09:00:00.000+09:00");
    await send({ ...december(), month: "2026-11" });

    const all = await months();
    expect(all.items.map((m) => m.month)).toEqual(["2026-12", "2026-11"]);
    expect(all.items[0]).toMatchObject({
      contentId: dec,
      candidateCount: 3,
      undecidedCount: 3,
    });

    const got = await detail(dec);
    expect(got.status).toBe(200);
    expect(got.json.groups.map((g) => [g.lane, g.theme])).toEqual([
      ["liberal", "行動経済学"],
      ["en", "現在形の使い方"],
    ]);
    expect(got.json.groups[0].candidates.map((c) => c.id)).toEqual([
      "e1",
      "e2",
    ]);
    expect(got.json.groups[0].candidates[1]).toMatchObject({
      author: "",
      year: null,
      score: 82.5,
      selection: "undecided",
      selectedAt: null,
    });

    clock.set("2026-12-01T10:00:00.000+09:00");
    expect((await select(dec, "e1", { selection: "read" })).json).toEqual({
      id: "e1",
      selection: "read",
      selectedAt: "2026-12-01T10:00:00.000+09:00",
    });
    clock.set("2026-12-01T10:05:00.000+09:00");
    expect(
      (await select(dec, "e1", { selection: "skip" })).json.selectedAt,
    ).toBe("2026-12-01T10:05:00.000+09:00");
    clock.set("2026-12-01T10:10:00.000+09:00");
    expect(
      (await select(dec, "e1", { selection: "skip" })).json.selectedAt,
    ).toBe("2026-12-01T10:05:00.000+09:00");
    expect((await select(dec, "e1", { selection: "undecided" })).json).toEqual({
      id: "e1",
      selection: "undecided",
      selectedAt: null,
    });
    expect((await months()).items[0]).toMatchObject({ undecidedCount: 3 });

    expect((await select(dec, "zz", { selection: "read" })).status).toBe(404);
    expect((await select(999, "e1", { selection: "read" })).status).toBe(404);
    expect((await detail(999)).status).toBe(404);
    expect((await detail("abc")).status).toBe(404);
    const bad = await select(dec, "e1", { selection: "maybe" });
    expect(bad.status).toBe(400);
    expect(messageId(bad.json)).toBe("MSG-019");
    const origin = await select(dec, "e1", { selection: "read" }, "https://x");
    expect(origin.status).toBe(403);
    expect(
      db
        .prepare(
          "SELECT selection FROM books_candidate WHERE candidate_key = 'e1' AND content_id = ?",
        )
        .get(dec),
    ).toEqual({ selection: "undecided" });
  });
});

describe("TC196 sharpen が選択を読む（FN-059、IF-018）", () => {
  it("候補ごとの選択を送られた順に返し、無い月、形の違う月、別の鍵を断る", async () => {
    const dec = Number((await send(december())).json.contentId);
    await select(dec, "e2", { selection: "skip" });

    const got = await selections("2026-12");
    expect(got.status).toBe(200);
    expect(got.json).toEqual({
      month: "2026-12",
      selections: [
        // december() は English（n1）を先に送る。画面（FN-058）と違い、lane で並べ替えない。
        { id: "n1", lane: "en", selection: "undecided", selectedAt: null },
        { id: "e1", lane: "liberal", selection: "undecided", selectedAt: null },
        { id: "e2", lane: "liberal", selection: "skip", selectedAt: NOW },
      ],
    });

    const missing = await selections("2026-10");
    expect(missing.status).toBe(404);
    expect(messageId(missing.json)).toBe("MSG-070");
    expect(errorText(missing.json)).toBe(
      MESSAGES["MSG-070"].text.replace("{月}", "2026-10"),
    );
    const badMonth = await selections("2026-1");
    expect(badMonth.status).toBe(400);
    expect(errorText(badMonth.json)).toContain("month");
    expect((await selections("2026-12", KB)).status).toBe(401);
  });
});

describe("TC197 Inbox、検索、ホーム、AI に渡す内容（FN-017、FN-018、FN-020、3章 P07・P08）", () => {
  it("Inbox と新着・未読に入らず、検索で見つかり、ホームに未選択の数が出て、渡す内容に候補が入る", async () => {
    expect(createHomeView({ db, clock }).getHome().books).toBeNull();
    const dec = Number((await send(december())).json.contentId);

    expect(listInboxRows(db, null, 10)).toEqual([]);
    expect(countNewAndUnread(db)).toEqual({ newCount: 0, unreadCount: 0 });
    expect(
      searchContentRows(db, toSearchCondition("限定合理性")!, null, 10).map(
        (r) => [r.contentId, r.kind],
      ),
    ).toEqual([[dec, "books"]]);
    expect(createHomeView({ db, clock }).getHome().books).toEqual({
      contentId: dec,
      month: "2026-12",
      undecidedCount: 3,
    });
    await select(dec, "n1", { selection: "read" });
    expect(createHomeView({ db, clock }).getHome().books).toMatchObject({
      undecidedCount: 2,
    });

    const material = kindChat("books").buildAnswerMaterial(db, dec, {
      kind: "page",
      contentId: dec,
    });
    expect(material).toContain("Books 2026年12月");
    expect(material).toContain("## Essence: 行動経済学");
    expect(material).toContain("### 書名 e1");
    expect(material).toContain("理由 e1。限定合理性を学ぶ");
    expect(material).toContain("本人の選択 読む");
    expect(material).toContain("リンク: https://example.com/n1");
    expect(
      kindChat("books").buildAnswerMaterial(db, 999, {
        kind: "page",
        contentId: 999,
      }),
    ).toBeNull();
  });
});
