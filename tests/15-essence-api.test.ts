import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDeviceApiContext } from "../src/app/api/_entry/device-api";
import {
  getEnglishResult,
  getEnglishSetForSender,
} from "../src/app/api/_entry/english-provide";
import { postEnglishSet } from "../src/app/api/_entry/english-set";
import {
  getEssenceImage,
  getEssenceSet,
  listEssenceSets,
  putEssenceAnswer,
} from "../src/app/api/_entry/essence-learning";
import {
  putEssenceGrading,
  putEssenceImage,
} from "../src/app/api/_entry/essence-sender";
import { createDeviceKeyVerifier } from "../src/server/auth/device-key";
import { createSenderKeys } from "../src/server/auth/sender-key";
import { createContents } from "../src/server/contents";
import { type Database, openDatabase } from "../src/server/db/connection";
import { createHomeView } from "../src/server/home";
import { createIngest } from "../src/server/ingest";
import { createEnglishForSender } from "../src/server/kinds/english/provide";
import { buildEssenceAnswerMaterial } from "../src/server/kinds/essence/chat";
import { createEssenceLearning } from "../src/server/kinds/essence/learning";
import { createEssenceForSender } from "../src/server/kinds/essence/provide";
import { createFakeClock } from "../src/server/shared/clock";
import { createLogger } from "../src/server/shared/logger";
import { formatMessage } from "../src/server/shared/messages";
import { createSecret, hashSecret } from "../src/server/shared/secret";
import { splitAtQuestion } from "../src/ui/kinds/essence/lesson";
import { NOW, insertD1News, migrate } from "./fixtures/news";

// 15-essence の実装単位1〜3: 本質（sharpen の教養レーン。CR-026）の受け取り（IF-002 の lane=liberal と
// 4コマの画像）、sharpen が読む答え（IF-003）、採点の受け取り（IF-006）、端末の API（一覧、教材、完了、
// 4コマの画像）、ホームの本質のカードと未着、AI チャットに渡す内容。
// FN-007、FN-013、FN-020、FN-029〜FN-033、DD-01 M36、DD-02。受け入れ基準は DD-10 TC158〜TC163。

const ORIGIN = "http://localhost:48401";
const SETS = "http://127.0.0.1:48400/api/learning/sets";
const DATE = "2026-12-01";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
]);

let dir: string;
let logDir: string;
let db: Database;
let KS: string;
let KB: string;
let K1: string;
const clock = createFakeClock(NOW);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nexus-essence-"));
  logDir = join(dir, "logs");
  clock.set(NOW);
  db = openDatabase(join(dir, "nexus.db"));
  migrate(db);
  insertD1News(db);
  const keys = createSenderKeys({ db, clock });
  KB = keys.issue("brain-harness").key;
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

function logger() {
  return createLogger({ process: "web", clock, dir: logDir });
}

// sharpen の教養レーンの今の形（`drills/liberal/2026-11-28/set.json`。`no` は整数にして送る）。
function essenceSet(overrides: Record<string, unknown> = {}) {
  return {
    date: DATE,
    lane: "liberal",
    theme: "教養 W04_D01: 合理的選択モデルと限定合理性",
    source: "theme",
    lessonMd:
      "**行動経済学×経済学｜第1期 第4週 1日目**\n\n**今日の問い**: いちばんよいものを選ぶべきでしょうか。\n\n読み物の本文。満足化という考え方がある。",
    problems: [
      {
        no: 1,
        kind: "quiz",
        questionMd: "## 問1 気づく（あとで採点）\n\n何を数えますか。",
        answerMd: "**○ の答えの例**: 雨の日と晴れの日を数えて比べる。",
        answerType: "text",
        expected: "数えて比べる",
      },
    ],
    closingMd: "どこまでなら十分かを決めてみてください。",
    ...overrides,
  };
}

async function postSet(
  body: unknown,
  key: string = KS,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const log = logger();
  const handler = postEnglishSet({
    logger: log,
    senderKeys: createSenderKeys({ db, clock }),
    ingest: createIngest({ db, clock, logger: log }),
  });
  const response = await handler(
    new Request(SETS, {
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

function senderContext() {
  return {
    logger: logger(),
    senderKeys: createSenderKeys({ db, clock }),
    englishForSender: createEnglishForSender({ db }),
    essenceForSender: createEssenceForSender({ db, clock }),
    clock,
  };
}

async function readForSender(
  which: "set" | "result",
  date: string,
  lane = "liberal",
): Promise<{ status: number; json: Record<string, unknown> }> {
  const path = which === "set" ? `${SETS}/${date}` : `${SETS}/${date}/result`;
  const handler =
    which === "set"
      ? getEnglishSetForSender(senderContext())
      : getEnglishResult(senderContext());
  const response = await handler(
    new Request(`${path}?lane=${lane}`, {
      headers: { authorization: `Bearer ${KS}` },
    }),
    { params: Promise.resolve({ date }) },
  );
  return {
    status: response.status,
    json: (await response.json()) as Record<string, unknown>,
  };
}

async function putImage(
  date: string,
  body: Uint8Array,
  type: string,
  key: string = KS,
  lane = "liberal",
): Promise<{ status: number; json: Record<string, unknown> }> {
  const handler = putEssenceImage(senderContext());
  const response = await handler(
    new Request(`${SETS}/${date}/image?lane=${lane}`, {
      method: "PUT",
      headers: { authorization: `Bearer ${key}`, "content-type": type },
      body: new Blob([new Uint8Array(body)]),
    }),
    { params: Promise.resolve({ date }) },
  );
  return {
    status: response.status,
    json: (await response.json()) as Record<string, unknown>,
  };
}

async function putGrading(
  date: string,
  body: unknown,
  key: string = KS,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const handler = putEssenceGrading(senderContext());
  const response = await handler(
    new Request(`${SETS}/${date}/grading`, {
      method: "PUT",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ date }) },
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
    essence: createEssenceLearning({ db, clock }),
  };
}

function deviceRequest(path: string, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  headers.set("cookie", `nexus_device=${K1}`);
  if (init.method !== undefined && init.method !== "GET") {
    headers.set("origin", ORIGIN);
  }
  return new Request(`${ORIGIN}${path}`, { ...init, headers });
}

async function getSet(contentId: number) {
  const response = await getEssenceSet(deviceContext())(
    deviceRequest(`/api/app/essence/sets/${contentId}`),
    { params: Promise.resolve({ contentId: String(contentId) }) },
  );
  return {
    status: response.status,
    json: (await response.json()) as Record<string, unknown>,
  };
}

async function putAnswer(contentId: number, body: unknown) {
  const response = await putEssenceAnswer(deviceContext())(
    deviceRequest(`/api/app/essence/sets/${contentId}/answer`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ contentId: String(contentId) }) },
  );
  return {
    status: response.status,
    json: (await response.json()) as Record<string, unknown>,
  };
}

function essenceId(date: string): number {
  const row = db
    .prepare(
      "SELECT content_id FROM content WHERE kind = 'essence' AND target_date = ?",
    )
    .get(date);
  if (row === undefined) throw new Error(`${date} の本質が無い`);
  return Number(row.content_id);
}

function count(sql: string, ...params: (string | number)[]): number {
  return Number((db.prepare(sql).get(...params) as { n: number | bigint }).n);
}

describe("TC158 本質のセットの受け取り（IF-002 の lane=liberal。FN-007、BD-06 IF-002 3.3、RD-03 R06）", () => {
  it("lane=liberal のセットを本質として残し、同じ日付は置き換えて答えと画像と採点を残す", async () => {
    const first = await postSet(essenceSet());
    expect(first.status).toBe(200);
    expect(first.json.date).toBe(DATE);
    const id = essenceId(DATE);
    expect(
      db
        .prepare("SELECT kind, title FROM content WHERE content_id = ?")
        .get(id),
    ).toEqual({
      kind: "essence",
      title: "教養 W04_D01: 合理的選択モデルと限定合理性",
    });
    // 英語の教材は作らない。
    expect(
      count("SELECT COUNT(*) AS n FROM content WHERE kind = 'english'"),
    ).toBe(0);
    // 答え、画像、採点を入れてから、同じ日付を送り直す。
    expect(
      (await putAnswer(id, { answers: [{ no: 1, answer: "数える" }] })).status,
    ).toBe(200);
    expect((await putImage(DATE, JPEG, "image/jpeg")).status).toBe(200);
    expect(
      (
        await putGrading(DATE, {
          lane: "liberal",
          grades: [{ no: 1, grade: "o", feedbackMd: "よい" }],
        })
      ).status,
    ).toBe(200);
    const second = await postSet(
      essenceSet({ theme: "教養 W04_D01: 置き換えた単元" }),
    );
    expect(second.status).toBe(200);
    expect(essenceId(DATE)).toBe(id);
    expect(
      count("SELECT COUNT(*) AS n FROM content WHERE kind = 'essence'"),
    ).toBe(1);
    const detail = await getSet(id);
    expect(detail.json.unitTitle).toBe("教養 W04_D01: 置き換えた単元");
    expect(detail.json.hasImage).toBe(true);
    expect(detail.json.lastAnswer).not.toBeNull();
    expect(detail.json.grading).not.toBeNull();
  });

  it("手元で解く問題、読む教材、問題の無いセット、重なる問題番号を断り、何も残さない", async () => {
    const cases: [Record<string, unknown>, string][] = [
      [
        essenceSet({
          problems: [{ no: 1, kind: "code", questionMd: "q", answerMd: "a" }],
        }),
        "kind",
      ],
      [essenceSet({ read: { date: DATE } }), "read"],
      [essenceSet({ problems: [] }), "problems"],
      [
        essenceSet({
          problems: [
            { no: 1, questionMd: "q", answerMd: "a" },
            { no: 1, questionMd: "q2", answerMd: "a2" },
          ],
        }),
        "no",
      ],
      [
        essenceSet({ problems: [{ no: "1", questionMd: "q", answerMd: "a" }] }),
        "no",
      ],
    ];
    for (const [body, field] of cases) {
      const result = await postSet(body);
      expect(result.status, field).toBe(400);
      expect((result.json.error as Record<string, unknown>).message).toBe(
        formatMessage("MSG-033", { 項目: field }),
      );
    }
    expect(
      count("SELECT COUNT(*) AS n FROM content WHERE kind = 'essence'"),
    ).toBe(0);
  });

  it("本質のレッスンの本文で検索の本文を作る（RD-03 R19）", async () => {
    await postSet(essenceSet());
    const page = createContents({ db, clock }).searchContents("満足化", {
      after: null,
      limit: 30,
    });
    expect(page.items.map((item: { kind: string }) => item.kind)).toEqual([
      "essence",
    ]);
  });
});

describe("TC159 sharpen が本質のセットと答えを読む（IF-003 の lane=liberal。FN-013）", () => {
  it("セットは原文に date と receivedAt を足して返し、無い日付は MSG-053", async () => {
    await postSet(essenceSet());
    const found = await readForSender("set", DATE);
    expect(found.status).toBe(200);
    expect(found.json.lane).toBe("liberal");
    expect(found.json.receivedAt).toBe(NOW);
    const missing = await readForSender("set", "2026-11-01");
    expect(missing.status).toBe(404);
    expect((missing.json.error as Record<string, unknown>).messageId).toBe(
      "MSG-053",
    );
  });

  it("答えは完了の前は MSG-035。完了の後は答えを返し、採点が返れば ○△× も添える", async () => {
    await postSet(essenceSet());
    const before = await readForSender("result", DATE);
    expect(before.status).toBe(404);
    expect((before.json.error as Record<string, unknown>).messageId).toBe(
      "MSG-035",
    );
    await putAnswer(essenceId(DATE), { answers: [{ no: 1, answer: "" }] });
    const answered = await readForSender("result", DATE);
    expect(answered.status).toBe(200);
    expect(answered.json).toMatchObject({
      date: DATE,
      grades: [{ no: 1, answer: "" }],
      feeling: "",
      gradedAt: null,
    });
    clock.set("2026-12-01T21:00:00.000+09:00");
    await putGrading(DATE, {
      lane: "liberal",
      grades: [{ no: 1, grade: "x", feedbackMd: "空欄は ×" }],
    });
    const graded = await readForSender("result", DATE);
    expect(graded.json.grades).toEqual([{ no: 1, answer: "", grade: "x" }]);
    expect(graded.json.gradedAt).toBe("2026-12-01T21:00:00.000+09:00");
  });

  it("英語の lane=en は英語のセットだけを読み、本質を返さない", async () => {
    await postSet(essenceSet());
    const english = await readForSender("set", DATE, "en");
    expect(english.status).toBe(404);
    expect((english.json.error as Record<string, unknown>).messageId).toBe(
      "MSG-036",
    );
  });
});

describe("TC160 4コマの画像の受け取り（IF-002 3.3。FN-030）", () => {
  it("JPEG と PNG を受け取り、同じ日付は置き換える。端末へは受け取った種類で返す", async () => {
    await postSet(essenceSet());
    const id = essenceId(DATE);
    expect((await putImage(DATE, JPEG, "image/jpeg")).status).toBe(200);
    expect(
      (await putImage(DATE, PNG, "image/png; charset=binary")).status,
    ).toBe(200);
    const response = await getEssenceImage(deviceContext())(
      deviceRequest(`/api/app/essence/sets/${id}/image`),
      { params: Promise.resolve({ contentId: String(id) }) },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG);
  });

  it("種類か中身が JPEG・PNG でない、lane が違う、セットの無い日付、2 MiB を超える、別の配信元の鍵を断る", async () => {
    await postSet(essenceSet());
    const reject = async (
      result: Promise<{ status: number; json: Record<string, unknown> }>,
      status: number,
      messageId: string,
    ) => {
      const { status: got, json } = await result;
      expect(got).toBe(status);
      expect((json.error as Record<string, unknown>).messageId).toBe(messageId);
    };
    await reject(putImage(DATE, JPEG, "image/gif"), 400, "MSG-033");
    await reject(putImage(DATE, PNG, "image/jpeg"), 400, "MSG-033");
    await reject(putImage(DATE, JPEG, "image/jpeg", KS, "en"), 400, "MSG-033");
    await reject(putImage("2026-11-01", JPEG, "image/jpeg"), 404, "MSG-053");
    await reject(
      putImage(
        DATE,
        new Uint8Array(2 * 1024 * 1024 + 1).fill(0xff),
        "image/jpeg",
      ),
      413,
      "MSG-034",
    );
    await reject(putImage(DATE, JPEG, "image/jpeg", KB), 401, "MSG-032");
    expect(
      count(
        "SELECT COUNT(*) AS n FROM essence_set WHERE image_data IS NOT NULL",
      ),
    ).toBe(0);
  });
});

describe("TC161 採点の受け取り（IF-006。FN-029、RD-03 R28、R29）", () => {
  it("答えの無い日付は MSG-035、セットの無い日付は MSG-053、セットに無い問題番号は MSG-033 で断る", async () => {
    await postSet(essenceSet());
    const grading = {
      lane: "liberal",
      grades: [{ no: 1, grade: "o", feedbackMd: "よい" }],
    };
    const noAnswer = await putGrading(DATE, grading);
    expect(noAnswer.status).toBe(404);
    expect((noAnswer.json.error as Record<string, unknown>).messageId).toBe(
      "MSG-035",
    );
    const noSet = await putGrading("2026-11-01", grading);
    expect((noSet.json.error as Record<string, unknown>).messageId).toBe(
      "MSG-053",
    );
    await putAnswer(essenceId(DATE), {
      answers: [{ no: 1, answer: "数える" }],
    });
    const unknown = await putGrading(DATE, {
      ...grading,
      grades: [{ no: 2, grade: "o", feedbackMd: "" }],
    });
    expect(unknown.status).toBe(400);
    expect((unknown.json.error as Record<string, unknown>).message).toBe(
      formatMessage("MSG-033", { 項目: "grades" }),
    );
    expect((await putGrading(DATE, grading, KB)).status).toBe(401);
    expect(
      count(
        "SELECT COUNT(*) AS n FROM essence_answer WHERE grading_json IS NOT NULL",
      ),
    ).toBe(0);
  });

  it("同じ日付の採点は置き換え、本人がやり直しても採点は残す", async () => {
    await postSet(essenceSet());
    const id = essenceId(DATE);
    await putAnswer(id, { answers: [{ no: 1, answer: "最初の答え" }] });
    await putGrading(DATE, {
      lane: "liberal",
      grades: [{ no: 1, grade: "d", feedbackMd: "理由が無い" }],
    });
    clock.set("2026-12-01T22:00:00.000+09:00");
    const second = await putGrading(DATE, {
      lane: "liberal",
      grades: [{ no: 1, grade: "o", feedbackMd: "**両方あり**" }],
    });
    expect(second.json).toEqual({
      date: DATE,
      gradedAt: "2026-12-01T22:00:00.000+09:00",
    });
    await putAnswer(id, { answers: [{ no: 1, answer: "やり直した答え" }] });
    const detail = await getSet(id);
    expect(detail.json.lastAnswer).toMatchObject({
      answers: [{ no: 1, answer: "やり直した答え" }],
    });
    expect(detail.json.grading).toEqual({
      grades: [{ no: 1, grade: "o", feedbackMd: "**両方あり**" }],
      gradedAt: "2026-12-01T22:00:00.000+09:00",
    });
  });
});

describe("TC162 本質の端末の API（FN-031〜FN-033。DD-02 FN-032 考える前に答えを見せない）", () => {
  it("完了の前は問題の answerMd が null。○△× を付けずに完了でき、既読になり、完了の後は answerMd を返す", async () => {
    await postSet(essenceSet());
    const id = essenceId(DATE);
    const before = await getSet(id);
    expect(before.status).toBe(200);
    expect(before.json.problems).toEqual([
      {
        no: 1,
        phase: "after",
        questionMd: "## 問1 気づく（あとで採点）\n\n何を数えますか。",
        answerMd: null,
      },
    ]);
    expect(before.json.lastAnswer).toBeNull();
    expect(before.json.grading).toBeNull();
    expect(before.json.hasImage).toBe(false);

    const done = await putAnswer(id, { answers: [{ no: 1, answer: "" }] });
    expect(done.status).toBe(200);
    expect(done.json).toMatchObject({
      contentId: id,
      answers: [{ no: 1, answer: "" }],
    });
    const after = await getSet(id);
    expect((after.json.problems as { answerMd: string }[])[0].answerMd).toBe(
      "**○ の答えの例**: 雨の日と晴れの日を数えて比べる。",
    );
    expect((after.json.state as { isRead: boolean }).isRead).toBe(true);
  });

  it("問題番号がセットと合わない答えは 400 と MSG-019 で断り、何も残さない", async () => {
    await postSet(essenceSet());
    const id = essenceId(DATE);
    const wrong = await putAnswer(id, { answers: [{ no: 2, answer: "x" }] });
    expect(wrong.status).toBe(400);
    expect((wrong.json.error as Record<string, unknown>).messageId).toBe(
      "MSG-019",
    );
    expect(count("SELECT COUNT(*) AS n FROM essence_answer")).toBe(0);
  });

  it("一覧は新しい順で、完了と採点済みを返す。英語の教材は本質の教材として読めない", async () => {
    await postSet(essenceSet({ date: "2026-11-30" }));
    await postSet(essenceSet());
    await putAnswer(essenceId(DATE), { answers: [{ no: 1, answer: "a" }] });
    await putGrading(DATE, {
      lane: "liberal",
      grades: [{ no: 1, grade: "o", feedbackMd: "" }],
    });
    const response = await listEssenceSets(deviceContext())(
      deviceRequest("/api/app/essence/sets"),
    );
    const page = (await response.json()) as {
      items: { targetDate: string; isCompleted: boolean; isGraded: boolean }[];
    };
    expect(
      page.items.map(({ targetDate, isCompleted, isGraded }) => ({
        targetDate,
        isCompleted,
        isGraded,
      })),
    ).toEqual([
      { targetDate: DATE, isCompleted: true, isGraded: true },
      { targetDate: "2026-11-30", isCompleted: false, isGraded: false },
    ]);
  });
});

describe("TC163 ホームの本質のカードと AI チャットに渡す内容（FN-020、DD-02 3章 P07。CR-026）", () => {
  it("ホームは一番新しい本質の教材と、完了と採点が届いたかを返す", async () => {
    const home = createHomeView({ db, clock });
    expect(home.getHome().essence).toBeNull();
    await postSet(essenceSet());
    expect(home.getHome().essence).toEqual({
      contentId: essenceId(DATE),
      unitTitle: "教養 W04_D01: 合理的選択モデルと限定合理性",
      isCompleted: false,
      isGraded: false,
    });
    expect(home.getHome().notices).not.toContain("MSG-052");
  });

  it("AI に渡す内容は単元の名前とレッスンと問題文で、答えの例（answerMd）を含めない", async () => {
    await postSet(essenceSet());
    const material = buildEssenceAnswerMaterial(db, essenceId(DATE)) ?? "";
    expect(material).toContain("単元の名前: 教養 W04_D01");
    expect(material).toContain("満足化という考え方がある。");
    expect(material).toContain("何を数えますか。");
    expect(material).not.toContain("○ の答えの例");
  });

  it("4コマの画像は「今日の問い」の段落の後に置く（BD-03 SCR-013 3.2）", () => {
    expect(
      splitAtQuestion("見出し\n\n**今日の問い**: 問い\n\n本文1\n\n本文2"),
    ).toEqual({
      before: "見出し\n\n**今日の問い**: 問い",
      after: "本文1\n\n本文2",
    });
    expect(splitAtQuestion("問いの無い本文")).toEqual({
      before: "",
      after: "問いの無い本文",
    });
  });

  it("受け取りのログに鍵を残さない", async () => {
    await postSet(essenceSet());
    await putImage(DATE, JPEG, "image/jpeg");
    const path = join(logDir, "web-2026-12-01.log");
    expect(existsSync(path)).toBe(true);
    expect(readFileSync(path, "utf8")).not.toContain(KS);
  });
});

// CR-042: 教材の中で先に答える問題（`phase: "before"`）と、教材の区切りの行。
const DIVIDER = "## 問1に答えたあとで読む";
function v2Set(overrides: Record<string, unknown> = {}) {
  return essenceSet({
    lessonMd: `**今日の題材**: 部長は見送った。\n\n**先に考えてください**: なぜか。\n\n${DIVIDER}\n\n学ぶ部分。\n\n## この説明の限界\n\n- 限界。`,
    problems: [
      {
        no: 1,
        kind: "quiz",
        phase: "before",
        questionMd: "## 問1 先に考える\n\n理由を2つ。",
        answerMd: "答えの例1",
      },
      {
        no: 2,
        kind: "quiz",
        questionMd: "## 問2 見直す",
        answerMd: "答えの例2",
      },
      {
        no: 3,
        kind: "quiz",
        phase: "after",
        questionMd: "## 問3 別の場面",
        answerMd: "答えの例3",
      },
    ],
    ...overrides,
  });
}

describe("CR-042 教材の中で先に答える問題（phase）と区切りの行", () => {
  it("phase の before と after と省いた問題を受け取り、教材の API は phase を返し、完了の前は answerMd を返さない", async () => {
    const posted = await postSet(v2Set());
    expect(posted.status).toBe(200);
    const id = essenceId(DATE);
    const detail = await getSet(id);
    expect(detail.json.problems).toEqual([
      {
        no: 1,
        phase: "before",
        questionMd: "## 問1 先に考える\n\n理由を2つ。",
        answerMd: null,
      },
      { no: 2, phase: "after", questionMd: "## 問2 見直す", answerMd: null },
      { no: 3, phase: "after", questionMd: "## 問3 別の場面", answerMd: null },
    ]);
    // 教材は区切りの行も含めて、そのまま返す（隠すのは画面）。
    expect(detail.json.lessonMd).toContain(DIVIDER);
    // 完了は今と同じ形で、全部の問題の答えを一度に送る。
    const done = await putAnswer(id, {
      answers: [
        { no: 1, answer: "手間が心配" },
        { no: 2, answer: "" },
        { no: 3, answer: "" },
      ],
    });
    expect(done.status).toBe(200);
    const after = await getSet(id);
    expect(
      (after.json.problems as { answerMd: string }[]).map((p) => p.answerMd),
    ).toEqual(["答えの例1", "答えの例2", "答えの例3"]);
  });

  it("sharpen が読むセット（IF-003）は届いた原文のまま（phase も残る）", async () => {
    await postSet(v2Set());
    const set = createEssenceForSender({ db, clock }).readSet(DATE);
    expect((set?.problems as { phase?: string }[]).map((p) => p.phase)).toEqual(
      ["before", undefined, "after"],
    );
  });

  it("phase の値が before と after のほかなら 400（phase）、before があるのに区切りの行が無ければ 400（lessonMd）で断り、何も残さない", async () => {
    const cases: [Record<string, unknown>, string][] = [
      [
        v2Set({
          problems: [{ no: 1, phase: "first", questionMd: "q", answerMd: "a" }],
        }),
        "phase",
      ],
      [
        v2Set({
          problems: [{ no: 1, phase: null, questionMd: "q", answerMd: "a" }],
        }),
        "phase",
      ],
      [v2Set({ lessonMd: "題材。\n\n学ぶ部分。" }), "lessonMd"],
      // 行の全体でなければ区切りにしない。
      [v2Set({ lessonMd: `題材。\n\n${DIVIDER}。\n\n学ぶ部分。` }), "lessonMd"],
      [v2Set({ lessonMd: `題材。 ${DIVIDER}\n\n学ぶ部分。` }), "lessonMd"],
    ];
    for (const [body, field] of cases) {
      const result = await postSet(body);
      expect(result.status, field).toBe(400);
      expect((result.json.error as Record<string, unknown>).message).toBe(
        formatMessage("MSG-033", { 項目: field }),
      );
    }
    expect(
      count("SELECT COUNT(*) AS n FROM content WHERE kind = 'essence'"),
    ).toBe(0);
  });

  it("before の無いセットは区切りの行が無くても、あっても受け取る（今までどおり）", async () => {
    expect((await postSet(essenceSet())).status).toBe(200);
    expect(
      (
        await postSet(
          essenceSet({
            date: "2026-11-30",
            lessonMd: `題材。\n\n${DIVIDER}\n\n学ぶ部分。`,
          }),
        )
      ).status,
    ).toBe(200);
  });

  it("区切りの行は CRLF の行でも区切りにする", async () => {
    expect(
      (await postSet(v2Set({ lessonMd: `題材。\r\n${DIVIDER}\r\n学ぶ部分。` })))
        .status,
    ).toBe(200);
  });
});
