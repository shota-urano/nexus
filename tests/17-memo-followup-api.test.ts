import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDeviceApiContext } from "../src/app/api/_entry/device-api";
import {
  listConversationCaptures,
  listMemoRestatements,
  markMemoRestatementsTaken,
  putMemoCandidates,
  putMemoRecall,
  putMemoRestatement,
} from "../src/app/api/_entry/memo-followup";
import { createDeviceKeyVerifier } from "../src/server/auth/device-key";
import { createSenderKeys } from "../src/server/auth/sender-key";
import { createCaptures } from "../src/server/captures";
import { type Database, openDatabase } from "../src/server/db/connection";
import { createHomeView } from "../src/server/home";
import { createMemoFollowups } from "../src/server/memo-followups";
import { createFakeClock } from "../src/server/shared/clock";
import { createLogger } from "../src/server/shared/logger";
import { createSecret, hashSecret } from "../src/server/shared/secret";
import { runPurge } from "../src/jobs/purge";
import { NOW, insertD1News, migrate } from "./fixtures/news";

// 17-memo-followup の実装単位1: メモの続き（CR-032）。
// `/memo` で候補待ちを作る（FN-043）、候補と想起の受信（FN-047）、言い直し（FN-046）、
// 言い直しの提供（FN-048）、会話の中の表示（FN-045）、ホームの数と会話（FN-020）、下書きを消す（FN-022）。
// 受け入れ基準は DD-10 TC171〜TC174。

const ORIGIN = "http://localhost:48401";
const SENDER = "http://127.0.0.1:48400";

let dir: string;
let db: Database;
let K1: string;
let KC: string;
let KB: string;
let A1: number;
let CONV: number;
const clock = createFakeClock(NOW);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nexus-memo-"));
  clock.set(NOW);
  db = openDatabase(join(dir, "nexus.db"));
  migrate(db);
  A1 = insertD1News(db).A1;
  const keys = createSenderKeys({ db, clock });
  KC = keys.issue("brain-capture").key;
  KB = keys.issue("brain-harness").key;
  CONV = conversationOf(A1);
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
const followups = () => createMemoFollowups({ db, clock });

function conversationOf(contentId: number | null): number {
  const target =
    contentId === null ? null : JSON.stringify({ kind: "article", contentId });
  return Number(
    db
      .prepare(
        "INSERT INTO conversation (target_content_id, question_target_json, started_at, last_spoken_at) VALUES (?, ?, ?, ?)",
      )
      .run(contentId, target, NOW, NOW).lastInsertRowid,
  );
}

function memo(text = "一言", conversationId: number | null = CONV): number {
  return createCaptures({ db, clock }).add(
    "memo",
    text,
    { kind: "article", contentId: A1 },
    conversationId,
  ).captureId;
}

async function body(response: Response) {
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
    memoFollowups: followups(),
  };
}

const senderContext = () => ({
  logger: logger(),
  senderKeys: createSenderKeys({ db, clock }),
  memoFollowups: followups(),
});

async function listIn(conversationId: number | string) {
  const response = await listConversationCaptures(deviceContext())(
    new Request(`${ORIGIN}/api/app/conversations/${conversationId}/captures`, {
      headers: { cookie: `nexus_device=${K1}` },
    }),
    { params: Promise.resolve({ conversationId: String(conversationId) }) },
  );
  return {
    status: response.status,
    items: ((await response.json()) as { items?: Record<string, unknown>[] })
      .items,
  };
}

// 会話の中の書き残しのメモの続き。
async function list() {
  return ((await listIn(CONV)).items ?? []).map(
    (item) => item.followup as Record<string, unknown>,
  );
}

async function restate(captureId: number, payload: unknown) {
  return body(
    await putMemoRestatement(deviceContext())(
      new Request(`${ORIGIN}/api/app/memo-followups/${captureId}/restatement`, {
        method: "PUT",
        headers: {
          cookie: `nexus_device=${K1}`,
          origin: ORIGIN,
          "content-type": "application/json",
        },
        body: JSON.stringify(payload),
      }),
      { params: Promise.resolve({ captureId: String(captureId) }) },
    ),
  );
}

async function send(
  kind: "candidates" | "recall",
  captureId: number,
  payload: unknown,
  key = KC,
) {
  const handler =
    kind === "candidates"
      ? putMemoCandidates(senderContext())
      : putMemoRecall(senderContext());
  return body(
    await handler(
      new Request(`${SENDER}/api/captures/${captureId}/${kind}`, {
        method: "PUT",
        headers: {
          authorization: `Bearer ${key}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(payload),
      }),
      { params: Promise.resolve({ captureId: String(captureId) }) },
    ),
  );
}

async function readRestatements(key = KC) {
  return body(
    await listMemoRestatements(senderContext())(
      new Request(`${SENDER}/api/captures/restatements`, {
        headers: { authorization: `Bearer ${key}` },
      }),
    ),
  );
}

async function taken(captureIds: number[]) {
  return body(
    await markMemoRestatementsTaken(senderContext())(
      new Request(`${SENDER}/api/captures/restatements/taken`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${KC}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ captureIds }),
      }),
    ),
  );
}

const count = (sql: string) =>
  Number((db.prepare(sql).get() as { n: number }).n);

describe("TC171 メモの続きを一通り進める（FN-043、FN-045〜FN-048。RD-03 R34〜R36）", () => {
  it("/memo で候補待ちができ、候補 → 言い直し → 受け取り → 想起と下書き で完了する。AI の実行は増えない", async () => {
    const id = memo("満足化が分かりやすい");
    expect((await list())[0]).toMatchObject({
      captureId: id,
      memoText: "満足化が分かりやすい",
      state: "awaiting_candidates",
      candidates: null,
    });
    // 候補が届く前は言い直せない（Q-121 の AI の案）。
    expect((await restate(id, { text: "早すぎる" })).status).toBe(409);

    expect(
      await send("candidates", id, { candidates: ["案1", "案2", "案3"] }),
    ).toEqual({
      status: 200,
      json: { captureId: id, state: "awaiting_restatement" },
    });
    expect(count("SELECT COUNT(*) AS n FROM memo_followup")).toBe(1);

    const restated = await restate(id, {
      text: "  探す前に十分の線を決める  ",
    });
    expect(restated.status).toBe(200);
    expect(restated.json).toMatchObject({
      state: "awaiting_recall",
      restatement: "探す前に十分の線を決める",
      noConcept: false,
      restatementTaken: false,
    });
    // 受け取りの前は打ち直せる（Q-120 の AI の案）。
    expect(
      (await restate(id, { text: "探す前に十分の線を決めておく" })).status,
    ).toBe(200);

    const read = await readRestatements();
    expect(read.json.items).toEqual([
      expect.objectContaining({
        captureId: id,
        restatement: "探す前に十分の線を決めておく",
        noConcept: false,
        memoText: "満足化が分かりやすい",
      }),
    ]);
    // 想起は受け取りの前には受け取らない。
    expect(
      (await send("recall", id, { recalls: [], draftMd: "早い" })).status,
    ).toBe(409);
    expect((await taken([id])).json).toEqual({ takenCount: 1 });
    expect((await readRestatements()).json.items).toEqual([]);
    expect((await restate(id, { text: "もう一度" })).status).toBe(409);

    const recall = {
      recalls: [
        { text: "足るを知る", connection: "十分の線", source: "概念.md" },
      ],
      draftMd: "自分は、探す前に十分の線を決めておく。",
    };
    expect((await send("recall", id, recall)).json).toEqual({
      captureId: id,
      state: "done",
    });
    expect((await list())[0]).toMatchObject({
      state: "done",
      recalls: recall.recalls,
      draftMd: recall.draftMd,
    });
    // 発言にも AI の実行にもならない（AI に渡す文脈に入らない。NFR-016）。
    expect(count("SELECT COUNT(*) AS n FROM ai_run")).toBe(0);
    expect(count("SELECT COUNT(*) AS n FROM message")).toBe(0);
    // 完了の後は受け取らない。
    expect((await send("recall", id, recall)).status).toBe(409);
  });

  it("今回は概念なしは、下書きの無い想起だけを受け取る", async () => {
    const id = memo();
    await send("candidates", id, { candidates: ["案1"] });
    expect((await restate(id, { noConcept: true })).json).toMatchObject({
      restatement: null,
      noConcept: true,
    });
    await taken([id]);
    expect(
      (await send("recall", id, { recalls: [], draftMd: "下書き" })).status,
    ).toBe(400);
    expect(
      (await send("recall", id, { recalls: [], draftMd: null })).status,
    ).toBe(200);
  });
});

describe("TC172 メモの続きの断り（FN-046、FN-047）", () => {
  it("無い番号、/memo でない書き残し、形の違う本文、別の鍵を断る", async () => {
    const tryId = createCaptures({ db, clock }).add(
      "try",
      "試す",
      null,
    ).captureId;
    expect(
      (await send("candidates", tryId, { candidates: ["x"] })).status,
    ).toBe(404);
    expect((await send("candidates", 999, { candidates: ["x"] })).status).toBe(
      404,
    );
    const id = memo();
    expect((await send("candidates", id, { candidates: [] })).status).toBe(400);
    expect(
      (await send("candidates", id, { candidates: ["改行\nあり"] })).status,
    ).toBe(400);
    expect(
      (await send("candidates", id, { candidates: ["x"] }, KB)).status,
    ).toBe(401);
    expect((await restate(999, { noConcept: true })).status).toBe(404);
    expect((await restate(id, { text: "" })).status).toBe(400);
    expect((await restate(id, { text: "a", noConcept: true })).status).toBe(
      400,
    );
  });
});

describe("TC173 会話の中の表示とホームの数（FN-045、FN-043、FN-020。RD-03 R38、Q-117 の答え）", () => {
  it("会話に残した書き残しを書いた順に返し、/memo だけに続きが付く。完了しても出し続け、ホームは一番古い言い直し待ちの会話を返す", async () => {
    const captures = createCaptures({ db, clock });
    const done = memo("完了するもの");
    await send("candidates", done, { candidates: ["x"] });
    await restate(done, { noConcept: true });
    await taken([done]);
    await send("recall", done, { recalls: [], draftMd: null });
    const tryId = captures.add("try", "試す", null, CONV).captureId;
    const other = conversationOf(null);
    const otherTry = captures.add("try", "別の会話", null, other).captureId;
    const waiting = memo("言い直し待ち");
    await send("candidates", waiting, { candidates: ["x"] });

    const home = createHomeView({ db, clock }).getHome();
    expect(home.memoFollowupCount).toBe(1);
    expect(home.memoFollowupConversationId).toBe(CONV);

    clock.set("2027-01-09T08:00:00.000+09:00");
    const { items } = await listIn(CONV);
    expect(
      items?.map((item) => [
        item.captureId,
        item.kind,
        (item.followup as { state: string } | null)?.state ?? null,
      ]),
    ).toEqual([
      [done, "memo", "done"],
      [tryId, "try", null],
      [waiting, "memo", "awaiting_restatement"],
    ]);
    expect((await listIn(other)).items?.map((i) => i.captureId)).toEqual([
      otherTry,
    ]);
    expect((await listIn(999)).status).toBe(404);
    expect((await listIn("x")).status).toBe(404);
    // 無い会話には残せない。
    expect(() => captures.add("try", "残せない", null, 999)).toThrow();
  });
});

describe("TC174 下書きは完了から30日で消える（FN-022。RD-03 R37）", () => {
  it("BAT-002 は30日を過ぎた下書きの文だけを消し、言い直しと想起は残す", async () => {
    const id = memo();
    await send("candidates", id, { candidates: ["x"] });
    await restate(id, { text: "言い直し" });
    await taken([id]);
    await send("recall", id, {
      recalls: [{ text: "想起", connection: "", source: "" }],
      draftMd: "下書き",
    });
    clock.set("2026-12-30T08:00:00.000+09:00");
    runPurge({ db, clock });
    expect(
      db
        .prepare(
          "SELECT draft_md, restatement_text, recalls_json FROM memo_followup WHERE capture_id = ?",
        )
        .get(id),
    ).toMatchObject({ draft_md: "下書き" });
    clock.set("2026-12-31T08:00:01.000+09:00");
    runPurge({ db, clock });
    expect(
      db
        .prepare(
          "SELECT draft_md, restatement_text FROM memo_followup WHERE capture_id = ?",
        )
        .get(id),
    ).toEqual({ draft_md: null, restatement_text: "言い直し" });
  });
});
