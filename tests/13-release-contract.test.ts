import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Ajv2020 from "ajv/dist/2020";
import { parse as parseYaml } from "yaml";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDevices } from "../src/server/auth/devices";
import { createSenderKeys } from "../src/server/auth/sender-key";
import {
  type Database,
  databasePath,
  openDatabase,
} from "../src/server/db/connection";
import { createIngest } from "../src/server/ingest";
import { ENGLISH_KIND } from "../src/server/kinds/english/ingest";
import { ESSENCE_KIND } from "../src/server/kinds/essence/ingest";
import { RESEARCH_KIND } from "../src/server/kinds/research/ingest";
import { createFakeClock } from "../src/server/shared/clock";
import { createLogger } from "../src/server/shared/logger";
import { createSecret, hashSecret } from "../src/server/shared/secret";
import { NOW, insertD1News, migrate } from "./fixtures/news";

// 13-release の実装単位3: 全ての operation の応答を `docs/api/openapi.yaml` と照らす契約のテスト
// （NFR-015、DD-01 M10、ADR-021、DD-04 1章「実装との一致の確かめ方」、DD-04 3.4）。受け入れ基準は DD-10 TC102。
// DD-04 2章の全ての operation について、正常の応答と、定義ファイルに書いた全ての 4xx の応答と、
// DB の失敗を差し込んだときの 500 の応答（`streamReply` は送り始める前の失敗）を、本物の道
// （src/app/**/route.ts）から Web サーバと同じ部品（環境変数の設定で開く DB）まで通して起こし、
//   - 状態の番号が、その operation の定義ファイルの responses にあること
//   - 本文が、その状態の番号の schema に Ajv で合うこと（本文を定めていない応答は本文が空であること）
// を確かめる。前提の状態は DD-10 2章の「共通」（D1 を入れた一時の DB、日本時間の今 2026-12-01 08:00、
// 端末 `ipad` の鍵 K1 の Cookie、NEXUS のオリジンの `Origin`）。

const ORIGIN = "http://localhost:48401";
const OPENAPI_PATH = join(__dirname, "..", "docs", "api", "openapi.yaml");
const ENV_NAMES = [
  "NEXUS_ENV",
  "NEXUS_DATA_DIR",
  "NEXUS_LOG_DIR",
  "NEXUS_ORIGIN",
] as const;
const HTTP_METHODS = ["get", "put", "post", "delete", "patch"] as const;
// 配信元の本文の上限（BD-06 IF-001 3.2 は 1 MiB、IF-002 3.2 と IF-005 3.2 は 256 KiB）。
const NEWS_BATCH_LIMIT_BYTES = 1024 * 1024;
const ENGLISH_SET_LIMIT_BYTES = 256 * 1024;
const RESEARCH_REPORT_LIMIT_BYTES = 256 * 1024;
// 本質の4コマの画像は 2 MiB、採点は 64 KiB まで（BD-06 IF-002 3.3、IF-006 3.2。CR-026）。
const ESSENCE_IMAGE_LIMIT_BYTES = 2 * 1024 * 1024;
const ESSENCE_GRADING_LIMIT_BYTES = 64 * 1024;
// JPEG の先頭の印（FF D8 FF）で始まる小さな本文。
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a]);
const MISSING_ID = 999_999;

// ---- 定義ファイル ----

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

interface OperationDef {
  method: string;
  path: string;
  responses: Record<string, JsonObject>;
}

const openapi = parseYaml(readFileSync(OPENAPI_PATH, "utf8")) as JsonObject;
const components = openapi.components as JsonObject;

function resolveResponse(response: JsonObject): JsonObject {
  const ref = response.$ref;
  if (typeof ref !== "string") return response;
  const prefix = "#/components/responses/";
  if (!ref.startsWith(prefix)) throw new Error(`読めない参照: ${ref}`);
  const resolved = (components.responses as JsonObject)[
    ref.slice(prefix.length)
  ];
  if (resolved === undefined) throw new Error(`参照の先が無い: ${ref}`);
  return resolveResponse(resolved as JsonObject);
}

function readOperations(): Map<string, OperationDef> {
  const result = new Map<string, OperationDef>();
  for (const [path, item] of Object.entries(openapi.paths as JsonObject)) {
    for (const method of HTTP_METHODS) {
      const operation = (item as JsonObject)[method] as JsonObject | undefined;
      if (operation === undefined) continue;
      const responses: Record<string, JsonObject> = {};
      for (const [status, response] of Object.entries(
        operation.responses as JsonObject,
      )) {
        responses[status] = resolveResponse(response as JsonObject);
      }
      result.set(String(operation.operationId), { method, path, responses });
    }
  }
  return result;
}

const OPERATIONS = readOperations();

// 定義ファイルの schema（OpenAPI 3.1 は JSON Schema 2020-12）を Ajv で使えるようにする。
// `#/components/schemas/X` の参照を、同じ schema の `$defs` の参照に置き換えて組み立てる。
function toLocalRefs(value: Json): Json {
  if (Array.isArray(value)) return value.map(toLocalRefs);
  if (value === null || typeof value !== "object") return value;
  const result: JsonObject = {};
  for (const [key, item] of Object.entries(value)) {
    result[key] =
      key === "$ref" &&
      typeof item === "string" &&
      item.startsWith("#/components/schemas/")
        ? `#/$defs/${item.slice("#/components/schemas/".length)}`
        : toLocalRefs(item);
  }
  return result;
}

const DEFS = toLocalRefs(components.schemas) as JsonObject;
const ajv = new Ajv2020({ allErrors: true });

function validatorFor(schema: Json) {
  const local = toLocalRefs(schema) as JsonObject;
  return ajv.compile({ ...local, $defs: DEFS });
}

// 応答が定義ファイルに合うことを確かめる（TC102 の期待結果）。
async function expectContract(
  operationId: string,
  response: Response,
): Promise<void> {
  const operation = OPERATIONS.get(operationId);
  if (operation === undefined) {
    throw new Error(`定義ファイルに無い operation: ${operationId}`);
  }
  const status = String(response.status);
  const defined = Object.keys(operation.responses);
  expect(
    defined,
    `${operationId} が定義ファイルに無い状態の番号 ${status} を返した`,
  ).toContain(status);

  const content = operation.responses[status].content as JsonObject | undefined;
  if (content === undefined) {
    expect(
      await response.text(),
      `${operationId} の ${status} は本文を定めていない`,
    ).toBe("");
    return;
  }

  const contentType = (response.headers.get("content-type") ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  expect(
    Object.keys(content),
    `${operationId} の ${status} の Content-Type ${contentType}`,
  ).toContain(contentType);
  const schema = (content[contentType] as JsonObject).schema as Json;
  const body: unknown =
    contentType === "application/json"
      ? await response.json()
      : await response.text();
  const validate = validatorFor(schema);
  const ok = validate(body);
  expect(
    ok,
    `${operationId} の ${status} の本文が schema に合わない: ${ajv.errorsText(
      validate.errors,
    )}\n${JSON.stringify(body).slice(0, 2000)}`,
  ).toBe(true);
}

// ---- 試験の Web サーバ ----

// 本物の道を、新しいモジュールの組で読み込む（Web サーバの部品 `webContext` はプロセスに1つなので、
// DB の失敗を差し込むときは、組ごと作り直す）。
async function loadRoutes() {
  return {
    webContext: await import("../src/app/api/_entry/web-context"),
    home: await import("../src/app/api/app/home/route"),
    galaxy: await import("../src/app/api/app/news/galaxy/route"),
    article: await import("../src/app/api/app/news/articles/[contentId]/route"),
    opened:
      await import("../src/app/api/app/contents/[contentId]/opened/route"),
    read: await import("../src/app/api/app/contents/[contentId]/read/route"),
    saved: await import("../src/app/api/app/contents/[contentId]/saved/route"),
    englishSets: await import("../src/app/api/app/english/sets/route"),
    englishSet:
      await import("../src/app/api/app/english/sets/[contentId]/route"),
    englishAnswer:
      await import("../src/app/api/app/english/sets/[contentId]/answer/route"),
    inbox: await import("../src/app/api/app/contents/inbox/route"),
    search: await import("../src/app/api/app/contents/search/route"),
    savedList: await import("../src/app/api/app/contents/saved/route"),
    conversations: await import("../src/app/api/app/conversations/route"),
    conversation:
      await import("../src/app/api/app/conversations/[conversationId]/route"),
    questions:
      await import("../src/app/api/app/conversations/[conversationId]/questions/route"),
    stream:
      await import("../src/app/api/app/messages/[messageId]/stream/route"),
    retry: await import("../src/app/api/app/messages/[messageId]/retry/route"),
    stop: await import("../src/app/api/app/messages/[messageId]/stop/route"),
    dismiss:
      await import("../src/app/api/app/messages/[messageId]/dismiss/route"),
    register: await import("../src/app/register/route"),
    health: await import("../src/app/api/health/route"),
    newsBatch: await import("../src/app/api/inbox/batches/route"),
    learningSets: await import("../src/app/api/learning/sets/route"),
    learningSet: await import("../src/app/api/learning/sets/[date]/route"),
    learningResult:
      await import("../src/app/api/learning/sets/[date]/result/route"),
    researchReports: await import("../src/app/api/research/reports/route"),
    researchTopics: await import("../src/app/api/app/research/topics/route"),
    researchReport:
      await import("../src/app/api/app/research/reports/[contentId]/route"),
    approachSeen:
      await import("../src/app/api/app/research/reports/[contentId]/approaches/[no]/seen/route"),
    // 本質（CR-026）。
    essenceSets: await import("../src/app/api/app/essence/sets/route"),
    essenceSet:
      await import("../src/app/api/app/essence/sets/[contentId]/route"),
    essenceAnswer:
      await import("../src/app/api/app/essence/sets/[contentId]/answer/route"),
    essenceImage:
      await import("../src/app/api/app/essence/sets/[contentId]/image/route"),
    learningImage:
      await import("../src/app/api/learning/sets/[date]/image/route"),
    learningGrading:
      await import("../src/app/api/learning/sets/[date]/grading/route"),
    // チャットからの書き残し（CR-031）。
    captures: await import("../src/app/api/app/captures/route"),
    capturesForSender: await import("../src/app/api/captures/route"),
    capturesTaken: await import("../src/app/api/captures/taken/route"),
    kuraKeep:
      await import("../src/app/api/app/contents/[contentId]/kura/route"),
    kuraNotes:
      await import("../src/app/api/app/contents/[contentId]/kura/notes/route"),
    keepsForSender: await import("../src/app/api/captures/keeps/route"),
    keepsTaken: await import("../src/app/api/captures/keeps/taken/route"),
    // 知らせ（CR-033）。
    noticesForSender: await import("../src/app/api/notices/route"),
    notices: await import("../src/app/api/app/notices/route"),
    notice: await import("../src/app/api/app/notices/[contentId]/route"),
    // 単語帳（CR-034）。
    vocab: await import("../src/app/api/app/vocab/route"),
    vocabWords: await import("../src/app/api/app/vocab/words/route"),
    vocabWord: await import("../src/app/api/app/vocab/words/[wordId]/route"),
    vocabLearned:
      await import("../src/app/api/app/vocab/words/[wordId]/learned/route"),
    vocabAnswers:
      await import("../src/app/api/app/vocab/words/[wordId]/answers/route"),
    vocabSender: await import("../src/app/api/vocab/words/route"),
    // 思考トレ（CR-038）。
    thinkingTopics: await import("../src/app/api/thinking/topics/route"),
    thinkingRecord:
      await import("../src/app/api/thinking/records/[date]/route"),
    thinkingList: await import("../src/app/api/app/thinking/route"),
    thinking: await import("../src/app/api/app/thinking/[date]/route"),
    thinkingOpened:
      await import("../src/app/api/app/thinking/[date]/opened/route"),
    thinkingAnswer:
      await import("../src/app/api/app/thinking/[date]/answers/[step]/route"),
    thinkingWeakness:
      await import("../src/app/api/app/thinking/[date]/weakness/route"),
    thinkingRetry:
      await import("../src/app/api/app/thinking/[date]/retry/route"),
    thinkingTurns:
      await import("../src/app/api/app/thinking/[date]/turns/route"),
    thinkingTimer:
      await import("../src/app/api/app/thinking/[date]/timer/route"),
    // Books（CR-036）。
    booksForSender: await import("../src/app/api/books/route"),
    booksSelections:
      await import("../src/app/api/books/[month]/selections/route"),
    books: await import("../src/app/api/app/books/route"),
    booksList: await import("../src/app/api/app/books/[contentId]/route"),
    bookSelection:
      await import("../src/app/api/app/books/[contentId]/candidates/[candidateId]/selection/route"),
    // デザインのリンク（CR-043）。
    designs: await import("../src/app/api/app/designs/route"),
    design: await import("../src/app/api/app/designs/[designId]/route"),
    designsForSender: await import("../src/app/api/designs/route"),
    designsAnalyzed: await import("../src/app/api/designs/analyzed/route"),
    // デザインの解析結果（CR-044）。
    designEntries: await import("../src/app/api/app/designs/entries/route"),
    designEntry:
      await import("../src/app/api/app/designs/entries/[entryId]/route"),
    designEntryScreenshot:
      await import("../src/app/api/app/designs/entries/[entryId]/screenshot/route"),
    designEntryPut:
      await import("../src/app/api/designs/entries/[entryKey]/route"),
    // パーツ図鑑（CR-045）。
    designParts: await import("../src/app/api/app/designs/parts/route"),
    designPartImage:
      await import("../src/app/api/app/designs/parts/[partKey]/examples/[position]/image/route"),
    designPartPut: await import("../src/app/api/designs/parts/[partKey]/route"),
    // メモの続き（CR-032）。
    conversationCaptures:
      await import("../src/app/api/app/conversations/[conversationId]/captures/route"),
    memoRestatement:
      await import("../src/app/api/app/memo-followups/[captureId]/restatement/route"),
    memoCandidates:
      await import("../src/app/api/captures/[captureId]/candidates/route"),
    memoRecall:
      await import("../src/app/api/captures/[captureId]/recall/route"),
    memoRestatements:
      await import("../src/app/api/captures/restatements/route"),
    memoRestatementsTaken:
      await import("../src/app/api/captures/restatements/taken/route"),
  };
}

type Routes = Awaited<ReturnType<typeof loadRoutes>>;

interface Seed {
  K1: string;
  KB: string;
  KS: string;
  KR: string;
  // brain-capture の鍵（CR-031）。
  KC: string;
  // kura-capture の鍵（CR-050）。
  KU: string;
  // vuln-watch の鍵と、知らせ N1（CR-033）。
  KV: string;
  // vogue の鍵（CR-043）。
  KT: string;
  // デザインの解析結果（スクリーンショットあり。CR-044）。
  DE1: number;
  N1: number;
  // Books（CR-036）: 2026-11 の一覧（候補 b1）。
  B1: number;
  // 単語帳（CR-034）: V1 未学習、V2 今日が期日の学習中、V3 未学習（消す）、V4 先が期日の学習中。
  V1W: number;
  V2W: number;
  V3W: number;
  V4W: number;
  // メモの続き（CR-032）: M1 言い直し待ち、M2 受け取り済みの想起・下書き待ち、M3 候補待ち、M4 完了。
  M1: number;
  M2: number;
  M3: number;
  M4: number;
  registrationCode: string;
  A1: number;
  E1: number;
  E2: number;
  E1_DATE: string;
  E2_DATE: string;
  // 課題 rag-eval の1週目の週報（D2 の課題 B の1週目と同じ形。CR-020）。
  R1: number;
  // 本質（CR-026）: 2026-12-01 の V1（完了済み、4コマあり）と 2026-11-30 の V2（未完了、4コマなし）。
  V1: number;
  V2: number;
  V1_DATE: string;
  V2_DATE: string;
  // A1 の会話（発言なし）。
  C1: number;
  // 作成中の応答がある会話。
  C2: number;
  // 完了した AI の発言と、失敗した AI の発言。
  doneReply: number;
  failedReply: number;
}

interface Server {
  dir: string;
  db: Database;
  routes: Routes;
  seed: Seed;
}

const reading = (date: string) => ({
  date,
  format: "story",
  title: "A Morning Walk",
  scene: "park",
  summary: "朝の散歩",
  paragraphs: [
    {
      sentences: [
        {
          en: "I walk in the park.",
          ja: "私は公園を歩く。",
          notes: [{ text: "walk", kind: "verb", ja: "歩く" }],
        },
      ],
    },
  ],
});

// D1 の英語のセット（DD-10 3章）: 問題 3 問（choice、text、answerType なし）、読む教材あり。
const englishPayload = (date: string, theme: string) => ({
  date,
  lane: "en",
  theme,
  source: "theme",
  lessonMd: "# 現在形\n\n習慣を表す。",
  problems: [
    {
      no: 1,
      questionMd: "正しいものを選ぶ",
      answerMd: "b",
      answerType: "choice",
      expected: "b",
      choices: ["a", "b", "c"],
    },
    {
      no: 2,
      questionMd: "語を書く",
      answerMd: "walk",
      answerType: "text",
      expected: "walk",
    },
    { no: 3, questionMd: "訳す", answerMd: "私は歩く。" },
  ],
  closingMd: "また明日。",
  read: reading(date),
});

// 本質のセット（sharpen の教養レーン。BD-06 IF-002 3.3。CR-026）。
const essencePayload = (date: string) => ({
  date,
  lane: "liberal",
  theme: "教養 W04_D01: 合理的選択モデルと限定合理性",
  source: "theme",
  lessonMd: "**今日の問い**: いちばんよいものを選ぶべきか\n\n読み物の本文。",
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
});

function seedD1(db: Database, logDir: string): Seed {
  const clock = createFakeClock(NOW);
  const run = (sql: string, ...params: (string | number | null)[]) =>
    Number(db.prepare(sql).run(...params).lastInsertRowid);

  const { A1 } = insertD1News(db);
  const K1 = createSecret();
  run(
    "INSERT INTO device (device_name, device_key_hash, registered_at, last_used_at) VALUES ('ipad', ?, ?, ?)",
    hashSecret(K1),
    "2026-11-20T09:00:00.000+09:00",
    NOW,
  );
  const senderKeys = createSenderKeys({ db, clock });
  const KB = senderKeys.issue("brain-harness").key;
  const KS = senderKeys.issue("sharpen").key;
  const KR = senderKeys.issue("brain-research").key;
  const KC = senderKeys.issue("brain-capture").key;
  const KU = senderKeys.issue("kura-capture").key;
  const KV = senderKeys.issue("vuln-watch").key;
  const KT = senderKeys.issue("vogue").key;
  // デザインの解析結果 DE1（vogue が集めた。JPEG のスクリーンショット付き。CR-044）。
  const DE1 = Number(
    db
      .prepare(
        `INSERT INTO design_entry (entry_key, source, url, title, kind, tastes_json, summary,
           parts_json, received_at, updated_at, screenshot_type, screenshot)
         VALUES ('contract-a', 'vogue', 'https://contract.example/a', 'Contract A', 'site',
           '[{"key":"noir","name":"ノワール"}]', '黒い地', '[{"name":"ヒーロー"}]', ?, ?, 'image/jpeg', ?)`,
      )
      .run(NOW, NOW, new Uint8Array([0xff, 0xd8, 0xff, 0xd9])).lastInsertRowid,
  );
  // パーツ図鑑のパーツ hero（実例は DE1 の1枚。CR-045）。
  db.prepare(
    `INSERT INTO design_part (part_key, name_ja, name_en, description, part_group, sort_order,
       received_at, updated_at)
     VALUES ('hero', 'ヒーロー', 'hero section', '最初の画面の主役の区画', 'section', 3, ?, ?)`,
  ).run(NOW, NOW);
  db.prepare(
    `INSERT INTO design_part_example (part_key, position, entry_key, title, url, image_type, image)
     VALUES ('hero', 1, 'contract-a', 'Contract A', 'https://contract.example/a', 'image/jpeg', ?)`,
  ).run(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
  const registrationCode = createDevices({ db, clock }).add("android").code;

  // 英語: 2026-11-30 の E2（完了済み）、2026-12-01 の E1（未完了）。
  const ingest = createIngest({
    db,
    clock,
    logger: createLogger({ process: "web", clock, dir: logDir }),
  });
  const receive = (set: Record<string, unknown>) => {
    const outcome = ingest.receive(
      "sharpen",
      ENGLISH_KIND,
      set,
      JSON.stringify(set),
    );
    if (!outcome.ok) throw new Error("英語のセットを入れられない");
  };
  const E2_DATE = "2026-11-30";
  const E1_DATE = "2026-12-01";
  clock.set("2026-11-30T06:00:00.000+09:00");
  receive(englishPayload(E2_DATE, "進行形"));
  clock.set(NOW);
  receive(englishPayload(E1_DATE, "現在形の使い方"));
  const englishId = (date: string) =>
    Number(
      db
        .prepare(
          "SELECT content_id FROM content WHERE kind = 'english' AND target_date = ?",
        )
        .get(date)?.content_id,
    );
  const E1 = englishId(E1_DATE);
  const E2 = englishId(E2_DATE);

  // 週報: 課題 rag-eval の1週目（2026-11-23 送り）。受け取りの関数で入れる（DD-10 3章 D2）。
  const research = {
    source: "brain-research",
    topicId: "rag-eval",
    topicTitle: "RAG の評価",
    week: 1,
    sentOn: "2026-11-23",
    status: "ended",
    answerMd: "評価の軸を先に決める。",
    approaches: [
      {
        title: "評価の軸を決める",
        howToMd: "正しさと網羅の2つの軸を先に決める。",
        sourceUrls: [
          "https://example.com/research/axis",
          "https://example.com/research/axis-2",
        ],
        marks: ["added", "disputed"],
        counterMd: "反対の意見。",
        // 方法の番号（CR-024）。`markApproachSeen` の 200 の確かめに使う。
        no: 1,
      },
    ],
    unknownsMd: "人の評価との差。",
    changesMd: "初めての週報",
  };
  clock.set("2026-11-23T07:00:00.000+09:00");
  const researchOutcome = ingest.receive(
    "brain-research",
    RESEARCH_KIND,
    research,
    JSON.stringify(research),
  );
  if (!researchOutcome.ok) throw new Error("週報を入れられない");
  clock.set(NOW);
  const R1 = Number(
    db
      .prepare(
        "SELECT r.content_id FROM research_report AS r JOIN research_topic AS t ON t.topic_id = r.topic_id WHERE t.topic_key = 'rag-eval' AND r.week = 1",
      )
      .get()?.content_id,
  );
  run(
    "INSERT INTO english_answer (content_id, answers_json, completed_at) VALUES (?, ?, ?)",
    E2,
    JSON.stringify([
      { no: 1, grade: "o", answer: "b" },
      { no: 2, grade: "d", answer: "walks" },
      { no: 3, grade: "x" },
    ]),
    "2026-11-30T21:15:00.000+09:00",
  );

  // 本質: V1（2026-12-01。完了済み、4コマあり）と V2（2026-11-30。未完了）。CR-026。
  const V1_DATE = "2026-12-01";
  const V2_DATE = "2026-11-30";
  for (const date of [V2_DATE, V1_DATE]) {
    const set = essencePayload(date);
    const outcome = ingest.receive(
      "sharpen",
      ESSENCE_KIND,
      set,
      JSON.stringify(set),
    );
    if (!outcome.ok)
      throw new Error(`本質のセットを入れられない: ${JSON.stringify(outcome)}`);
  }
  const essenceId = (date: string) =>
    Number(
      db
        .prepare(
          "SELECT content_id FROM content WHERE kind = 'essence' AND target_date = ?",
        )
        .get(date)?.content_id,
    );
  const V1 = essenceId(V1_DATE);
  const V2 = essenceId(V2_DATE);
  run(
    "INSERT INTO essence_answer (content_id, answers_json, completed_at) VALUES (?, ?, ?)",
    V1,
    JSON.stringify([{ no: 1, answer: "雨の日と晴れの日を数えて比べる" }]),
    "2026-12-01T07:30:00.000+09:00",
  );
  db.prepare(
    "UPDATE essence_set SET image_media_type = 'image/jpeg', image_data = ?, image_received_at = ? WHERE content_id = ?",
  ).run(JPEG_BYTES, "2026-12-01T05:31:00.000+09:00", V1);

  // メモの続き（CR-032）。
  const memo = (state: string) => {
    const captureId = run(
      "INSERT INTO capture (kind, body_text, content_id, content_copy_json, created_at) VALUES ('memo', '一言', ?, ?, ?)",
      A1,
      JSON.stringify({
        contentId: A1,
        kind: "news",
        title: "記事",
        url: null,
        materialMd: "",
        phrase: null,
        sentence: null,
      }),
      "2026-12-01T07:00:00.000+09:00",
    );
    const at = "2026-12-01T07:10:00.000+09:00";
    const values: Record<string, string> = {
      awaiting_candidates: `('awaiting_candidates', NULL, NULL, NULL, 0, NULL, NULL, NULL, NULL, NULL)`,
      awaiting_restatement: `('awaiting_restatement', '["候補1"]', '${at}', NULL, 0, NULL, NULL, NULL, NULL, NULL)`,
      awaiting_recall: `('awaiting_recall', '["候補1"]', '${at}', '言い直し', 0, '${at}', '${at}', NULL, NULL, NULL)`,
      done: `('done', '["候補1"]', '${at}', '言い直し', 0, '${at}', '${at}', '[]', '下書き', '${at}')`,
    };
    db.prepare(
      `INSERT INTO memo_followup (capture_id, state, candidates_json, candidates_at, restatement_text, no_concept, restated_at, restatement_taken_at, recalls_json, draft_md, completed_at)
       SELECT ?, * FROM (VALUES ${values[state]})`,
    ).run(captureId);
    return captureId;
  };
  const M1 = memo("awaiting_restatement");
  const M2 = memo("awaiting_recall");
  const M3 = memo("awaiting_candidates");
  const M4 = memo("done");

  // 知らせ（CR-033）: vuln-watch の要対応1件。
  const N1 = run(
    "INSERT INTO content (kind, title, target_date, received_at, delivery_id) VALUES ('notice', '要対応 JPCERT/CC', '2026-12-01', '2026-12-01T07:00:00.000+09:00', NULL)",
  );
  db.prepare(
    "INSERT INTO notice (content_id, sender, slug, level, body_md, first_received_at) VALUES (?, 'vuln-watch', 'jpcert-1', 'alert', '本文', '2026-12-01T07:00:00.000+09:00')",
  ).run(N1);

  // 単語帳（CR-034）。
  const vocabWord = (
    word: string,
    state: string,
    last: string | null,
    next: string | null,
  ) =>
    run(
      "INSERT INTO vocab_word (word, meaning, example, state, first_date, last_date, streak, next_date, last_result, added_by) VALUES (?, '意味', ?, ?, '2026-11-20', ?, 0, ?, '', 'import')",
      word,
      `${word} it → 訳`,
      state,
      last,
      next,
    );
  const V1W = vocabWord("alpha", "unlearned", null, null);
  const V2W = vocabWord("beta", "learning", "2026-11-30", "2026-12-01");
  const V3W = vocabWord("gamma", "unlearned", null, null);
  const V4W = vocabWord("delta", "learning", "2026-11-30", "2027-01-01");

  // 思考トレ（CR-038）: 11-21 は v1 まで、11-22 と 11-23 はお題だけ、11-24 は評価まで、11-25 は反論が失敗。
  const AT = "2026-11-20T08:00:00.000+09:00";
  for (const date of [
    "2026-11-21",
    "2026-11-22",
    "2026-11-23",
    "2026-11-24",
    "2026-11-25",
  ]) {
    db.prepare(
      "INSERT INTO thinking_topic (thinking_date, kind, theme, topic_md, answer_format_md, adversary_role_md, judge_role_md, received_at) VALUES (?, 'judgment', 'テーマ', 'お題', '型', '反論役', '評価役', ?)",
    ).run(date, AT);
  }
  db.prepare(
    "INSERT INTO thinking_record (thinking_date, opened_at, v1_text, v1_confidence, v1_locked_at) VALUES ('2026-11-21', ?, 'v1', 50, ?)",
  ).run(AT, AT);
  db.prepare(
    "INSERT INTO thinking_record (thinking_date, opened_at, v1_text, v1_confidence, v1_locked_at, adversary_md, adversary_done_at, v2_text, v2_confidence, v2_locked_at, evaluation_md, evaluation_done_at, weakness_draft) VALUES ('2026-11-24', ?, 'v1', 50, ?, '反論', ?, 'v2', 60, ?, '評価', ?, '下書き')",
  ).run(AT, AT, AT, AT, AT);
  db.prepare(
    "INSERT INTO thinking_record (thinking_date, opened_at, v1_text, v1_confidence, v1_locked_at) VALUES ('2026-11-25', ?, 'v1', 50, ?)",
  ).run(AT, AT);
  db.prepare(
    "INSERT INTO ai_run (purpose, state, thinking_date, attempt, created_at, started_at, finished_at, failure_reason) VALUES ('adversary', 'failed', '2026-11-25', 2, ?, ?, ?, 'AI_TIMEOUT: 時間の上限')",
  ).run(AT, AT, AT);
  // 壁打ちの回（CR-046）: 11-26 は v1 の後で AI の発言が1つ、中断が1つ。
  db.prepare(
    "INSERT INTO thinking_topic (thinking_date, kind, theme, topic_md, answer_format_md, sparring_role_md, essence_md, previous_score_md, received_at) VALUES ('2026-11-26', 'purpose', 'テーマ', 'お題', '型', '壁打ち役', '本質', '昨日 70%', ?)",
  ).run(AT);
  db.prepare(
    "INSERT INTO thinking_record (thinking_date, opened_at, v1_text, v1_confidence, v1_locked_at, last_activity_at) VALUES ('2026-11-26', ?, 'v1', 50, ?, ?)",
  ).run(AT, AT, AT);
  db.prepare(
    "INSERT INTO thinking_turn (thinking_date, seq, speaker, body, created_at, done_at) VALUES ('2026-11-26', 1, 'ai', '反論', ?, ?)",
  ).run(AT, AT);
  db.prepare(
    "INSERT INTO thinking_pause (thinking_date, seq, reason, paused_at, resumed_at) VALUES ('2026-11-26', 1, 'idle', ?, ?)",
  ).run(AT, AT);

  // Books（CR-036）: 2026-11 の一覧に候補1件（b1）。
  const B1 = run(
    "INSERT INTO content (kind, title, target_date, received_at, delivery_id) VALUES ('books', 'Books 2026年11月', '2026-11-01', '2026-11-01T06:00:00.000+09:00', NULL)",
  );
  db.prepare(
    "INSERT INTO books_list (content_id, month, first_received_at) VALUES (?, '2026-11', '2026-11-01T06:00:00.000+09:00')",
  ).run(B1);
  db.prepare(
    "INSERT INTO books_candidate (content_id, candidate_key, position, lane, theme, title, kind, reason_md) VALUES (?, 'b1', 0, 'liberal', '行動経済学', 'ファスト＆スロー', 'book', '理由')",
  ).run(B1);

  // 会話: A1 の会話 C1（発言なし）。
  const SPOKEN_AT = "2026-11-30T21:00:00.000+09:00";
  const conversation = () =>
    run(
      "INSERT INTO conversation (target_content_id, question_target_json, started_at, last_spoken_at) VALUES (?, ?, ?, ?)",
      A1,
      JSON.stringify({ kind: "article", contentId: A1 }),
      SPOKEN_AT,
      SPOKEN_AT,
    );
  const owner = (conversationId: number) =>
    run(
      "INSERT INTO message (conversation_id, speaker, body_md, sent_at) VALUES (?, 'owner', '要点は？', ?)",
      conversationId,
      SPOKEN_AT,
    );
  const ai = (conversationId: number, state: string, body: string) =>
    run(
      "INSERT INTO message (conversation_id, speaker, body_md, sent_at, reply_state, reply_to_message_id) VALUES (?, 'ai', ?, ?, ?, ?)",
      conversationId,
      body,
      SPOKEN_AT,
      state,
      owner(conversationId),
    );
  const C1 = conversation();
  // メモの続きは C1 に残した書き残し（CR-032）。
  db.prepare("UPDATE capture SET conversation_id = ? WHERE kind = 'memo'").run(
    C1,
  );
  // 409 の前提: 作成中の応答がある会話。
  const C2 = conversation();
  ai(C2, "writing", "");
  const C3 = conversation();
  const doneReply = ai(C3, "done", "要点は3つある。");
  const failedReply = ai(C3, "failed", "");

  return {
    K1,
    KB,
    KS,
    KR,
    KC,
    KU,
    KV,
    KT,
    DE1,
    N1,
    B1,
    V1W,
    V2W,
    V3W,
    V4W,
    M1,
    M2,
    M3,
    M4,
    registrationCode,
    A1,
    E1,
    E2,
    E1_DATE,
    E2_DATE,
    R1,
    V1,
    V2,
    V1_DATE,
    V2_DATE,
    C1,
    C2,
    doneReply,
    failedReply,
  };
}

const savedEnv: Record<string, string | undefined> = {};
const servers: Server[] = [];

async function startServer(): Promise<Server> {
  const dir = mkdtempSync(join(tmpdir(), "nexus-13-contract-"));
  process.env.NEXUS_ENV = "test";
  process.env.NEXUS_DATA_DIR = dir;
  process.env.NEXUS_LOG_DIR = join(dir, "logs");
  process.env.NEXUS_ORIGIN = ORIGIN;
  const db = openDatabase(databasePath(dir));
  migrate(db);
  const seed = seedD1(db, join(dir, "seed-logs"));
  vi.resetModules();
  const routes = await loadRoutes();
  const server = { dir, db, routes, seed };
  servers.push(server);
  return server;
}

function stopServer(server: Server): void {
  try {
    const { aiJobs } = server.routes.webContext.webContext();
    if (aiJobs.db.isOpen) aiJobs.close();
  } catch {
    // 部品を作れなかった組は閉じるものが無い。
  }
  if (server.db.isOpen) server.db.close();
  rmSync(server.dir, { recursive: true, force: true });
}

// DB の失敗を差し込む（DD-10 TC102 の 500 の応答）。鍵を確かめた後で、Web サーバの DB を閉じる。
// 鍵を求めない operation は、呼ぶ前に閉じる。
type Failure = "afterDeviceKey" | "afterSenderKey" | "beforeCall";

function injectDbFailure(server: Server, failure: Failure): void {
  const context = server.routes.webContext.webContext();
  const closeDb = () => {
    if (context.aiJobs.db.isOpen) context.aiJobs.db.close();
  };
  if (failure === "beforeCall") {
    closeDb();
  } else if (failure === "afterDeviceKey") {
    const keys = context.deviceApi.deviceKeys;
    const verify = keys.verify.bind(keys);
    keys.verify = (key) => {
      const result = verify(key);
      closeDb();
      return result;
    };
  } else {
    const keys = context.senderKeys;
    const verify = keys.verify.bind(keys);
    keys.verify = (key, usedInterface) => {
      const result = verify(key, usedInterface);
      closeDb();
      return result;
    };
  }
}

// ---- 要求 ----

interface Call {
  cookie?: string | null;
  origin?: string | null;
  bearer?: string | null;
  body?: string;
  headers?: Record<string, string>;
}

function request(
  server: Server,
  method: string,
  path: string,
  call: Call = {},
): Request {
  const headers = new Headers(call.headers);
  const cookie =
    call.cookie === undefined ? `nexus_device=${server.seed.K1}` : call.cookie;
  if (cookie !== null) headers.set("cookie", cookie);
  const origin = call.origin === undefined ? ORIGIN : call.origin;
  if (origin !== null && method !== "GET") headers.set("origin", origin);
  if (call.bearer !== undefined && call.bearer !== null) {
    headers.set("authorization", `Bearer ${call.bearer}`);
  }
  if (call.body !== undefined) headers.set("content-type", "application/json");
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers,
    body: call.body,
  });
}

const json = (value: unknown) => JSON.stringify(value);
const params = <T extends Record<string, string>>(value: T) => ({
  params: Promise.resolve(value),
});
const NO_COOKIE: Call = { cookie: null };
const OTHER_ORIGIN: Call = { origin: "https://evil.example" };

const newsBatch = (date: string) => ({
  source: "brain-collect",
  date,
  items: [
    {
      slug: "0123456789ab",
      kind: "read",
      title: "契約のテストの記事",
      bodyMd: "本文",
      url: "https://example.com/news/contract",
      imageUrl: null,
      theme: "AI",
    },
  ],
});

// IF-005 の週報（BD-06 IF-005 3.2。方法 1 件）。
const researchReport = () => ({
  source: "brain-research",
  topicId: "second-brain",
  topicTitle: "RAG の評価",
  week: 1,
  sentOn: "2026-12-01",
  status: "active",
  answerMd: "評価の軸を先に決める。",
  approaches: [
    {
      title: "評価の軸を決める",
      howToMd: "正しさと網羅の2つの軸を先に決める。",
      sourceUrls: ["https://example.com/research/axis"],
      marks: ["added"],
      counterMd: null,
    },
  ],
  unknownsMd: "",
  changesMd: "変化なし",
});

// 本文が上限を超える JSON（埋め草だけで上限のバイト数になる）。
function oversized(base: Record<string, unknown>, limit: number): string {
  return json({ ...base, pad: "x".repeat(limit) });
}

// ---- operation ごとの組 ----

interface Case {
  status: number;
  label: string;
  call: (server: Server) => Promise<Response>;
}

interface OperationCases {
  // 500 の応答のために DB の失敗を差し込む時点。
  failure: Failure;
  // 正常の応答の組（最初の組を、DB の失敗を差し込んで 500 の応答にも使う）。
  cases: Case[];
}

const CASES: Record<string, OperationCases> = {
  getHome: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "ホーム",
        call: (s) => s.routes.home.GET(request(s, "GET", "/api/app/home")),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.home.GET(request(s, "GET", "/api/app/home", NO_COOKIE)),
      },
    ],
  },
  getGalaxy: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "2026-12-01 の図",
        call: (s) =>
          s.routes.galaxy.GET(
            request(s, "GET", "/api/app/news/galaxy?date=2026-12-01"),
          ),
      },
      {
        status: 400,
        label: "date の形が違う",
        call: (s) =>
          s.routes.galaxy.GET(
            request(s, "GET", "/api/app/news/galaxy?date=abc"),
          ),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.galaxy.GET(
            request(s, "GET", "/api/app/news/galaxy", NO_COOKIE),
          ),
      },
    ],
  },
  getArticle: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "A1",
        call: (s) =>
          s.routes.article.GET(
            request(s, "GET", `/api/app/news/articles/${s.seed.A1}`),
            params({ contentId: String(s.seed.A1) }),
          ),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.article.GET(
            request(s, "GET", `/api/app/news/articles/${s.seed.A1}`, NO_COOKIE),
            params({ contentId: String(s.seed.A1) }),
          ),
      },
      {
        status: 404,
        label: "無い記事",
        call: (s) =>
          s.routes.article.GET(
            request(s, "GET", `/api/app/news/articles/${MISSING_ID}`),
            params({ contentId: String(MISSING_ID) }),
          ),
      },
    ],
  },
  listResearchTopics: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "課題の一覧",
        call: (s) =>
          s.routes.researchTopics.GET(
            request(s, "GET", "/api/app/research/topics"),
          ),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.researchTopics.GET(
            request(s, "GET", "/api/app/research/topics", NO_COOKIE),
          ),
      },
    ],
  },
  getResearchReport: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "課題 rag-eval の1週目",
        call: (s) =>
          s.routes.researchReport.GET(
            request(s, "GET", `/api/app/research/reports/${s.seed.R1}`),
            params({ contentId: String(s.seed.R1) }),
          ),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.researchReport.GET(
            request(
              s,
              "GET",
              `/api/app/research/reports/${s.seed.R1}`,
              NO_COOKIE,
            ),
            params({ contentId: String(s.seed.R1) }),
          ),
      },
      {
        status: 404,
        label: "週報でない内容（記事 A1）",
        call: (s) =>
          s.routes.researchReport.GET(
            request(s, "GET", `/api/app/research/reports/${s.seed.A1}`),
            params({ contentId: String(s.seed.A1) }),
          ),
      },
      {
        status: 404,
        label: "無い内容",
        call: (s) =>
          s.routes.researchReport.GET(
            request(s, "GET", `/api/app/research/reports/${MISSING_ID}`),
            params({ contentId: String(MISSING_ID) }),
          ),
      },
    ],
  },
  markApproachSeen: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "rag-eval の1週目の方法1を確かめる",
        call: (s) =>
          s.routes.approachSeen.POST(
            request(
              s,
              "POST",
              `/api/app/research/reports/${s.seed.R1}/approaches/1/seen`,
            ),
            params({ contentId: String(s.seed.R1), no: "1" }),
          ),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.approachSeen.POST(
            request(
              s,
              "POST",
              `/api/app/research/reports/${s.seed.R1}/approaches/1/seen`,
              NO_COOKIE,
            ),
            params({ contentId: String(s.seed.R1), no: "1" }),
          ),
      },
      {
        status: 403,
        label: "オリジンが違う",
        call: (s) =>
          s.routes.approachSeen.POST(
            request(
              s,
              "POST",
              `/api/app/research/reports/${s.seed.R1}/approaches/1/seen`,
              OTHER_ORIGIN,
            ),
            params({ contentId: String(s.seed.R1), no: "1" }),
          ),
      },
      {
        status: 404,
        label: "無い番号",
        call: (s) =>
          s.routes.approachSeen.POST(
            request(
              s,
              "POST",
              `/api/app/research/reports/${s.seed.R1}/approaches/99/seen`,
            ),
            params({ contentId: String(s.seed.R1), no: "99" }),
          ),
      },
    ],
  },
  markOpened: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "A1 を開く",
        call: (s) =>
          s.routes.opened.POST(
            request(s, "POST", `/api/app/contents/${s.seed.A1}/opened`, {
              body: "{}",
            }),
            params({ contentId: String(s.seed.A1) }),
          ),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.opened.POST(
            request(s, "POST", `/api/app/contents/${s.seed.A1}/opened`, {
              ...NO_COOKIE,
              body: "{}",
            }),
            params({ contentId: String(s.seed.A1) }),
          ),
      },
      {
        status: 403,
        label: "オリジンが違う",
        call: (s) =>
          s.routes.opened.POST(
            request(s, "POST", `/api/app/contents/${s.seed.A1}/opened`, {
              ...OTHER_ORIGIN,
              body: "{}",
            }),
            params({ contentId: String(s.seed.A1) }),
          ),
      },
      {
        status: 404,
        label: "無い内容",
        call: (s) =>
          s.routes.opened.POST(
            request(s, "POST", `/api/app/contents/${MISSING_ID}/opened`, {
              body: "{}",
            }),
            params({ contentId: String(MISSING_ID) }),
          ),
      },
    ],
  },
  setRead: {
    failure: "afterDeviceKey",
    cases: stateCases("read", "isRead"),
  },
  setSaved: {
    failure: "afterDeviceKey",
    cases: stateCases("saved", "isSaved"),
  },
  listEnglishSets: {
    failure: "afterDeviceKey",
    cases: listCases(
      (s, call, query) =>
        s.routes.englishSets.GET(
          request(s, "GET", `/api/app/english/sets${query}`, call),
        ),
      "",
    ),
  },
  getEnglishSet: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "E2（完了済み、読む教材あり）",
        call: (s) =>
          s.routes.englishSet.GET(
            request(s, "GET", `/api/app/english/sets/${s.seed.E2}`),
            params({ contentId: String(s.seed.E2) }),
          ),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.englishSet.GET(
            request(s, "GET", `/api/app/english/sets/${s.seed.E1}`, NO_COOKIE),
            params({ contentId: String(s.seed.E1) }),
          ),
      },
      {
        status: 404,
        label: "無い教材",
        call: (s) =>
          s.routes.englishSet.GET(
            request(s, "GET", `/api/app/english/sets/${MISSING_ID}`),
            params({ contentId: String(MISSING_ID) }),
          ),
      },
    ],
  },
  putEnglishAnswer: {
    failure: "afterDeviceKey",
    cases: (() => {
      const answer =
        (contentId: (s: Server) => number, body: unknown, call: Call = {}) =>
        (s: Server) =>
          s.routes.englishAnswer.PUT(
            request(s, "PUT", `/api/app/english/sets/${contentId(s)}/answer`, {
              ...call,
              body: json(body),
            }),
            params({ contentId: String(contentId(s)) }),
          );
      const grades = {
        grades: [
          { no: 1, grade: "o", answer: "b" },
          { no: 2, grade: "d", answer: "walks" },
          { no: 3, grade: "x" },
        ],
      };
      return [
        {
          status: 200,
          label: "E1 を完了",
          call: answer((s) => s.seed.E1, grades),
        },
        {
          status: 400,
          label: "grades が空",
          call: answer((s) => s.seed.E1, { grades: [] }),
        },
        {
          status: 401,
          label: "鍵なし",
          call: answer((s) => s.seed.E1, grades, NO_COOKIE),
        },
        {
          status: 403,
          label: "オリジンが違う",
          call: answer((s) => s.seed.E1, grades, OTHER_ORIGIN),
        },
        {
          status: 404,
          label: "無い教材",
          call: answer(() => MISSING_ID, grades),
        },
      ];
    })(),
  },
  listInbox: {
    failure: "afterDeviceKey",
    cases: listCases(
      (s, call, query) =>
        s.routes.inbox.GET(
          request(s, "GET", `/api/app/contents/inbox${query}`, call),
        ),
      "",
    ),
  },
  searchContents: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "「記事」で探す",
        call: (s) =>
          s.routes.search.GET(
            request(
              s,
              "GET",
              `/api/app/contents/search?q=${encodeURIComponent("記事")}`,
            ),
          ),
      },
      {
        status: 400,
        label: "q なし",
        call: (s) =>
          s.routes.search.GET(request(s, "GET", "/api/app/contents/search")),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.search.GET(
            request(
              s,
              "GET",
              `/api/app/contents/search?q=${encodeURIComponent("記事")}`,
              NO_COOKIE,
            ),
          ),
      },
    ],
  },
  listSaved: {
    failure: "afterDeviceKey",
    cases: listCases(
      (s, call, query) =>
        s.routes.savedList.GET(
          request(s, "GET", `/api/app/contents/saved${query}`, call),
        ),
      "",
    ),
  },
  listConversations: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "A1 の会話",
        call: (s) =>
          s.routes.conversations.GET(
            request(
              s,
              "GET",
              `/api/app/conversations?targetContentId=${s.seed.A1}`,
            ),
          ),
      },
      {
        status: 400,
        label: "targetContentId の形が違う",
        call: (s) =>
          s.routes.conversations.GET(
            request(s, "GET", "/api/app/conversations?targetContentId=abc"),
          ),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.conversations.GET(
            request(s, "GET", "/api/app/conversations", NO_COOKIE),
          ),
      },
    ],
  },
  createConversation: {
    failure: "afterDeviceKey",
    cases: (() => {
      const create =
        (body: (s: Server) => unknown, call: Call = {}) =>
        (s: Server) =>
          s.routes.conversations.POST(
            request(s, "POST", "/api/app/conversations", {
              ...call,
              body: json(body(s)),
            }),
          );
      const target = (s: Server) => ({
        target: { kind: "article", contentId: s.seed.A1 },
      });
      return [
        { status: 201, label: "A1 の会話を作る", call: create(target) },
        {
          status: 400,
          label: "target の kind が値に無い",
          call: create((s) => ({
            target: { kind: "unknown", contentId: s.seed.A1 },
          })),
        },
        { status: 401, label: "鍵なし", call: create(target, NO_COOKIE) },
        {
          status: 403,
          label: "オリジンが違う",
          call: create(target, OTHER_ORIGIN),
        },
      ];
    })(),
  },
  getConversation: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "C2（作成中の応答あり）",
        call: (s) =>
          s.routes.conversation.GET(
            request(s, "GET", `/api/app/conversations/${s.seed.C2}`),
            params({ conversationId: String(s.seed.C2) }),
          ),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.conversation.GET(
            request(s, "GET", `/api/app/conversations/${s.seed.C1}`, NO_COOKIE),
            params({ conversationId: String(s.seed.C1) }),
          ),
      },
      {
        status: 404,
        label: "無い会話",
        call: (s) =>
          s.routes.conversation.GET(
            request(s, "GET", `/api/app/conversations/${MISSING_ID}`),
            params({ conversationId: String(MISSING_ID) }),
          ),
      },
    ],
  },
  postQuestion: {
    failure: "afterDeviceKey",
    cases: (() => {
      const ask =
        (
          conversationId: (s: Server) => number,
          text: string,
          call: Call = {},
        ) =>
        (s: Server) =>
          s.routes.questions.POST(
            request(
              s,
              "POST",
              `/api/app/conversations/${conversationId(s)}/questions`,
              { ...call, body: json({ text }) },
            ),
            params({ conversationId: String(conversationId(s)) }),
          );
      const C1 = (s: Server) => s.seed.C1;
      return [
        {
          status: 202,
          label: "C1 に質問",
          call: ask(C1, "この記事の要点は？"),
        },
        { status: 400, label: "text が空", call: ask(C1, "") },
        { status: 401, label: "鍵なし", call: ask(C1, "要点は？", NO_COOKIE) },
        {
          status: 403,
          label: "オリジンが違う",
          call: ask(C1, "要点は？", OTHER_ORIGIN),
        },
        {
          status: 404,
          label: "無い会話",
          call: ask(() => MISSING_ID, "要点は？"),
        },
        {
          status: 409,
          label: "作成中の応答がある C2",
          call: ask((s) => s.seed.C2, "続きは？"),
        },
      ];
    })(),
  },
  streamReply: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "完了した応答（state を送って閉じる）",
        call: (s) =>
          s.routes.stream.GET(
            request(s, "GET", `/api/app/messages/${s.seed.doneReply}/stream`),
            params({ messageId: String(s.seed.doneReply) }),
          ),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.stream.GET(
            request(
              s,
              "GET",
              `/api/app/messages/${s.seed.doneReply}/stream`,
              NO_COOKIE,
            ),
            params({ messageId: String(s.seed.doneReply) }),
          ),
      },
      {
        status: 404,
        label: "無い発言",
        call: (s) =>
          s.routes.stream.GET(
            request(s, "GET", `/api/app/messages/${MISSING_ID}/stream`),
            params({ messageId: String(MISSING_ID) }),
          ),
      },
    ],
  },
  retryReply: {
    failure: "afterDeviceKey",
    cases: replyActionCases("retry"),
  },
  stopReply: {
    failure: "afterDeviceKey",
    cases: replyActionCases("stop"),
  },
  dismissReply: {
    failure: "afterDeviceKey",
    cases: replyActionCases("dismiss"),
  },
  openRegistration: {
    failure: "beforeCall",
    cases: [
      {
        status: 303,
        label: "有効な登録コード",
        call: (s) =>
          s.routes.register.GET(
            request(
              s,
              "GET",
              `/register?code=${encodeURIComponent(s.seed.registrationCode)}`,
              NO_COOKIE,
            ),
          ),
      },
      {
        status: 303,
        label: "通らない登録コード",
        call: (s) =>
          s.routes.register.GET(
            request(s, "GET", "/register?code=not-a-code", NO_COOKIE),
          ),
      },
    ],
  },
  getHealth: {
    failure: "beforeCall",
    cases: [
      {
        status: 200,
        label: "鍵なしで状態",
        call: async (s) => s.routes.health.GET(),
      },
    ],
  },
  postNewsBatch: {
    failure: "afterSenderKey",
    cases: (() => {
      const post =
        (body: string, bearer: (s: Server) => string | null) => (s: Server) =>
          s.routes.newsBatch.POST(
            request(s, "POST", "/api/inbox/batches", {
              cookie: null,
              origin: null,
              bearer: bearer(s),
              body,
            }),
          );
      const KB = (s: Server) => s.seed.KB;
      return [
        {
          status: 200,
          label: "記事 1 件",
          call: post(json(newsBatch("2026-12-02")), KB),
        },
        { status: 400, label: "JSON でない本文", call: post("not json", KB) },
        {
          status: 401,
          label: "sharpen の鍵",
          call: post(json(newsBatch("2026-12-02")), (s) => s.seed.KS),
        },
        {
          status: 413,
          label: "1 MiB を超える本文",
          call: post(
            oversized(newsBatch("2026-12-02"), NEWS_BATCH_LIMIT_BYTES),
            KB,
          ),
        },
      ];
    })(),
  },
  postEnglishSet: {
    failure: "afterSenderKey",
    cases: (() => {
      const post =
        (body: string, bearer: (s: Server) => string | null) => (s: Server) =>
          s.routes.learningSets.POST(
            request(s, "POST", "/api/learning/sets", {
              cookie: null,
              origin: null,
              bearer: bearer(s),
              body,
            }),
          );
      const KS = (s: Server) => s.seed.KS;
      const payload = englishPayload("2026-12-02", "未来形");
      return [
        {
          status: 200,
          label: "2026-12-02 のセット",
          call: post(json(payload), KS),
        },
        {
          status: 400,
          label: "問題の無いセット",
          call: post(json({ ...payload, problems: [] }), KS),
        },
        {
          status: 401,
          label: "brain-harness の鍵",
          call: post(json(payload), (s) => s.seed.KB),
        },
        {
          status: 413,
          label: "256 KiB を超える本文",
          call: post(oversized(payload, ENGLISH_SET_LIMIT_BYTES), KS),
        },
      ];
    })(),
  },
  postResearchReport: {
    failure: "afterSenderKey",
    cases: (() => {
      const post =
        (body: string, bearer: (s: Server) => string | null) => (s: Server) =>
          s.routes.researchReports.POST(
            request(s, "POST", "/api/research/reports", {
              cookie: null,
              origin: null,
              bearer: bearer(s),
              body,
            }),
          );
      const KR = (s: Server) => s.seed.KR;
      const payload = researchReport();
      return [
        {
          status: 200,
          label: "課題 second-brain の1週目",
          call: post(json(payload), KR),
        },
        {
          status: 400,
          label: "answerMd の無い週報",
          call: post(json({ ...payload, answerMd: undefined }), KR),
        },
        {
          status: 401,
          label: "brain-harness の鍵",
          call: post(json(payload), (s) => s.seed.KB),
        },
        {
          status: 413,
          label: "256 KiB を超える本文",
          call: post(oversized(payload, RESEARCH_REPORT_LIMIT_BYTES), KR),
        },
      ];
    })(),
  },
  getEnglishSetForSender: {
    failure: "afterSenderKey",
    cases: senderReadCases("set"),
  },
  // ---- 書き残し（CR-031） ----
  postCapture: {
    failure: "afterDeviceKey",
    cases: (() => {
      const post =
        (body: unknown, call: Call = {}) =>
        (s: Server) =>
          s.routes.captures.POST(
            request(s, "POST", "/api/app/captures", {
              ...call,
              body: json(body),
            }),
          );
      const memo = (s: Server) => ({
        kind: "memo",
        text: "分かりやすい",
        target: { kind: "article", contentId: s.seed.A1 },
        conversationId: s.seed.C1,
      });
      return [
        {
          status: 201,
          label: "A1 の /memo",
          call: (s: Server) => post(memo(s))(s),
        },
        {
          status: 400,
          label: "対象の無い /memo",
          call: post({ kind: "memo", text: "一言" }),
        },
        {
          status: 401,
          label: "鍵なし",
          call: post({ kind: "try", text: "試す" }, NO_COOKIE),
        },
        {
          status: 403,
          label: "オリジンが違う",
          call: post({ kind: "try", text: "試す" }, OTHER_ORIGIN),
        },
        {
          status: 404,
          label: "無い内容",
          call: post({
            kind: "memo",
            text: "一言",
            target: { kind: "page", contentId: MISSING_ID },
          }),
        },
      ];
    })(),
  },
  listCapturesForSender: {
    failure: "afterSenderKey",
    cases: (() => {
      const get = (bearer: (s: Server) => string) => (s: Server) =>
        s.routes.capturesForSender.GET(
          request(s, "GET", "/api/captures", {
            cookie: null,
            bearer: bearer(s),
          }),
        );
      return [
        {
          status: 200,
          label: "brain-capture の鍵",
          call: get((s) => s.seed.KC),
        },
        {
          status: 401,
          label: "brain-harness の鍵",
          call: get((s) => s.seed.KB),
        },
      ];
    })(),
  },
  markCapturesTaken: {
    failure: "afterSenderKey",
    cases: (() => {
      const post =
        (body: string, bearer: (s: Server) => string) => (s: Server) =>
          s.routes.capturesTaken.POST(
            request(s, "POST", "/api/captures/taken", {
              cookie: null,
              origin: null,
              bearer: bearer(s),
              body,
            }),
          );
      const KC = (s: Server) => s.seed.KC;
      return [
        {
          status: 200,
          label: "番号1",
          call: post(json({ captureIds: [1] }), KC),
        },
        {
          status: 400,
          label: "空の並び",
          call: post(json({ captureIds: [] }), KC),
        },
        {
          status: 401,
          label: "brain-harness の鍵",
          call: post(json({ captureIds: [1] }), (s) => s.seed.KB),
        },
        {
          status: 413,
          label: "16 KiB を超える本文",
          call: post(oversized({ captureIds: [1] }, 16 * 1024), KC),
        },
      ];
    })(),
  },
  // ---- 記事のアイコンから蔵に入れる（CR-050） ----
  ...((): Record<
    | "getKuraKeep"
    | "putKuraKeep"
    | "addKuraKeepNote"
    | "listKuraKeepsForSender"
    | "markKuraKeepsTaken",
    OperationCases
  > => {
    const send =
      (
        method: "GET" | "PUT" | "POST",
        body?: unknown,
        call: Call = {},
        id = (s: Server) => s.seed.A1,
      ) =>
      (s: Server) => {
        const notes = method === "POST" ? "/notes" : "";
        const target = request(
          s,
          method,
          `/api/app/contents/${id(s)}/kura${notes}`,
          body === undefined ? call : { ...call, body: json(body) },
        );
        const route = params({ contentId: String(id(s)) });
        if (method === "POST") return s.routes.kuraNotes.POST(target, route);
        return s.routes.kuraKeep[method](target, route);
      };
    const none = () => MISSING_ID;
    const writes = (method: "PUT" | "POST", ok: number, body: unknown) => [
      { status: ok, label: "A1", call: send(method, body) },
      { status: 400, label: "形が違う本文", call: send(method, {}) },
      { status: 401, label: "鍵なし", call: send(method, body, NO_COOKIE) },
      {
        status: 403,
        label: "オリジンが違う",
        call: send(method, body, OTHER_ORIGIN),
      },
      { status: 404, label: "無い内容", call: send(method, body, {}, none) },
    ];
    const taken =
      (body: string, bearer = (s: Server) => s.seed.KU) =>
      (s: Server) =>
        s.routes.keepsTaken.POST(
          request(s, "POST", "/api/captures/keeps/taken", {
            cookie: null,
            origin: null,
            bearer: bearer(s),
            body,
          }),
        );
    const list = (bearer: (s: Server) => string) => async (s: Server) => {
      await send("POST", { text: "ここが気になった" })(s);
      return s.routes.keepsForSender.GET(
        request(s, "GET", "/api/captures/keeps", {
          cookie: null,
          bearer: bearer(s),
        }),
      );
    };
    const one = { items: [{ key: "abcdefghijklmnop", revision: 1 }] };
    return {
      getKuraKeep: {
        failure: "afterDeviceKey",
        cases: [
          { status: 200, label: "A1", call: send("GET") },
          {
            status: 400,
            label: "英語の教材",
            call: send("GET", undefined, {}, (s) => s.seed.E1),
          },
          {
            status: 401,
            label: "鍵なし",
            call: send("GET", undefined, NO_COOKIE),
          },
          {
            status: 404,
            label: "無い内容",
            call: send("GET", undefined, {}, none),
          },
        ],
      },
      putKuraKeep: {
        failure: "afterDeviceKey",
        cases: writes("PUT", 200, { isKept: true }),
      },
      addKuraKeepNote: {
        failure: "afterDeviceKey",
        cases: writes("POST", 201, { text: "一言" }),
      },
      listKuraKeepsForSender: {
        failure: "afterSenderKey",
        cases: [
          { status: 200, label: "入れた A1", call: list((s) => s.seed.KU) },
          {
            status: 401,
            label: "brain-capture の鍵",
            call: list((s) => s.seed.KC),
          },
        ],
      },
      markKuraKeepsTaken: {
        failure: "afterSenderKey",
        cases: [
          { status: 200, label: "知らない名前", call: taken(json(one)) },
          { status: 400, label: "空の並び", call: taken(json({ items: [] })) },
          {
            status: 401,
            label: "brain-capture の鍵",
            call: taken(json(one), (s) => s.seed.KC),
          },
          {
            status: 413,
            label: "16 KiB を超える本文",
            call: taken(oversized(one, 16 * 1024)),
          },
        ],
      },
    };
  })(),
  // ---- デザインのリンク（CR-043） ----
  listDesignLinks: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "一覧",
        call: (s) =>
          s.routes.designs.GET(request(s, "GET", "/api/app/designs")),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.designs.GET(
            request(s, "GET", "/api/app/designs", NO_COOKIE),
          ),
      },
    ],
  },
  postDesignLink: {
    failure: "afterDeviceKey",
    cases: (() => {
      const post =
        (body: unknown, call: Call = {}) =>
        (s: Server) =>
          s.routes.designs.POST(
            request(s, "POST", "/api/app/designs", {
              ...call,
              body: json(body),
            }),
          );
      const link = { url: "https://contract.example/a", kind: "site" };
      return [
        { status: 201, label: "新しい URL", call: post(link) },
        { status: 200, label: "同じ URL", call: post(link) },
        {
          status: 400,
          label: "http で始まらない URL",
          call: post({ url: "contract.example" }),
        },
        { status: 401, label: "鍵なし", call: post(link, NO_COOKIE) },
        {
          status: 403,
          label: "オリジンが違う",
          call: post(link, OTHER_ORIGIN),
        },
      ];
    })(),
  },
  deleteDesignLink: {
    failure: "afterDeviceKey",
    cases: (() => {
      const del =
        (id: string, call: Call = {}) =>
        (s: Server) =>
          s.routes.design.DELETE(
            request(s, "DELETE", `/api/app/designs/${id}`, call),
            params({ designId: id }),
          );
      return [
        { status: 204, label: "無い番号も 204", call: del(String(MISSING_ID)) },
        { status: 401, label: "鍵なし", call: del("1", NO_COOKIE) },
        { status: 403, label: "オリジンが違う", call: del("1", OTHER_ORIGIN) },
        { status: 404, label: "数字でない番号", call: del("abc") },
      ];
    })(),
  },
  listDesignLinksForSender: {
    failure: "afterSenderKey",
    cases: (() => {
      const get = (bearer: (s: Server) => string) => (s: Server) =>
        s.routes.designsForSender.GET(
          request(s, "GET", "/api/designs", {
            cookie: null,
            bearer: bearer(s),
          }),
        );
      return [
        { status: 200, label: "vogue の鍵", call: get((s) => s.seed.KT) },
        { status: 401, label: "sharpen の鍵", call: get((s) => s.seed.KS) },
      ];
    })(),
  },
  markDesignLinksAnalyzed: {
    failure: "afterSenderKey",
    cases: (() => {
      const post =
        (body: string, bearer: (s: Server) => string) => (s: Server) =>
          s.routes.designsAnalyzed.POST(
            request(s, "POST", "/api/designs/analyzed", {
              cookie: null,
              origin: null,
              bearer: bearer(s),
              body,
            }),
          );
      const KT = (s: Server) => s.seed.KT;
      const one = { items: [{ designId: 1, kind: "gallery" }] };
      return [
        { status: 200, label: "番号1", call: post(json(one), KT) },
        { status: 400, label: "空の並び", call: post(json({ items: [] }), KT) },
        {
          status: 401,
          label: "sharpen の鍵",
          call: post(json(one), (s) => s.seed.KS),
        },
        {
          status: 413,
          label: "64 KiB を超える本文",
          call: post(oversized(one, 64 * 1024), KT),
        },
      ];
    })(),
  },
  // ---- 単語帳（CR-034） ----
  getVocabState: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "覚えると復習",
        call: (s) => s.routes.vocab.GET(request(s, "GET", "/api/app/vocab")),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.vocab.GET(request(s, "GET", "/api/app/vocab", NO_COOKIE)),
      },
    ],
  },
  listVocabWords: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "全部の語",
        call: (s) =>
          s.routes.vocabWords.GET(request(s, "GET", "/api/app/vocab/words")),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.vocabWords.GET(
            request(s, "GET", "/api/app/vocab/words", NO_COOKIE),
          ),
      },
    ],
  },
  addVocabWord: {
    failure: "afterDeviceKey",
    cases: (() => {
      const post =
        (body: unknown, call: Call = {}) =>
        (s: Server) =>
          s.routes.vocabWords.POST(
            request(s, "POST", "/api/app/vocab/words", {
              ...call,
              body: json(body),
            }),
          );
      const input = { word: "epsilon", meaning: "意味", example: "" };
      return [
        { status: 201, label: "新しい語", call: post(input) },
        { status: 400, label: "空の語", call: post({ ...input, word: "" }) },
        { status: 401, label: "鍵なし", call: post(input, NO_COOKIE) },
        {
          status: 403,
          label: "オリジンが違う",
          call: post(input, OTHER_ORIGIN),
        },
        {
          status: 409,
          label: "同じ語",
          call: post({ ...input, word: "ALPHA" }),
        },
      ];
    })(),
  },
  editVocabWord: {
    failure: "afterDeviceKey",
    cases: (() => {
      const put =
        (id: (s: Server) => number, body: unknown, call: Call = {}) =>
        (s: Server) =>
          s.routes.vocabWord.PUT(
            request(s, "PUT", `/api/app/vocab/words/${id(s)}`, {
              ...call,
              body: json(body),
            }),
            params({ wordId: String(id(s)) }),
          );
      const V4 = (s: Server) => s.seed.V4W;
      const input = { word: "delta", meaning: "直した意味", example: "" };
      return [
        { status: 200, label: "V4 を直す", call: put(V4, input) },
        {
          status: 400,
          label: "改行のある意味",
          call: put(V4, { ...input, meaning: "a\nb" }),
        },
        { status: 401, label: "鍵なし", call: put(V4, input, NO_COOKIE) },
        {
          status: 403,
          label: "オリジンが違う",
          call: put(V4, input, OTHER_ORIGIN),
        },
        { status: 404, label: "無い語", call: put(() => MISSING_ID, input) },
        {
          status: 409,
          label: "ほかの語と同じ",
          call: put(V4, { ...input, word: "alpha" }),
        },
      ];
    })(),
  },
  deleteVocabWord: {
    failure: "afterDeviceKey",
    cases: (() => {
      const del =
        (id: (s: Server) => number, call: Call = {}) =>
        (s: Server) =>
          s.routes.vocabWord.DELETE(
            request(s, "DELETE", `/api/app/vocab/words/${id(s)}`, call),
            params({ wordId: String(id(s)) }),
          );
      const V3 = (s: Server) => s.seed.V3W;
      return [
        { status: 204, label: "V3 を消す", call: del(V3) },
        { status: 401, label: "鍵なし", call: del(V3, NO_COOKIE) },
        { status: 403, label: "オリジンが違う", call: del(V3, OTHER_ORIGIN) },
        { status: 404, label: "無い語", call: del(() => MISSING_ID) },
      ];
    })(),
  },
  markVocabLearned: {
    failure: "afterDeviceKey",
    cases: (() => {
      const post =
        (id: (s: Server) => number, call: Call = {}) =>
        (s: Server) =>
          s.routes.vocabLearned.POST(
            request(s, "POST", `/api/app/vocab/words/${id(s)}/learned`, call),
            params({ wordId: String(id(s)) }),
          );
      return [
        { status: 200, label: "V1", call: post((s) => s.seed.V1W) },
        {
          status: 401,
          label: "鍵なし",
          call: post((s) => s.seed.V1W, NO_COOKIE),
        },
        {
          status: 403,
          label: "オリジンが違う",
          call: post((s) => s.seed.V1W, OTHER_ORIGIN),
        },
        { status: 404, label: "無い語", call: post(() => MISSING_ID) },
        {
          status: 409,
          label: "学習中の V4",
          call: post((s) => s.seed.V4W),
        },
      ];
    })(),
  },
  answerVocab: {
    failure: "afterDeviceKey",
    cases: (() => {
      const post =
        (id: (s: Server) => number, body: unknown, call: Call = {}) =>
        (s: Server) =>
          s.routes.vocabAnswers.POST(
            request(s, "POST", `/api/app/vocab/words/${id(s)}/answers`, {
              ...call,
              body: json(body),
            }),
            params({ wordId: String(id(s)) }),
          );
      const answer = { grade: "o", answer: "beta", retry: false };
      return [
        {
          status: 200,
          label: "V2 の ○",
          call: post((s) => s.seed.V2W, answer),
        },
        {
          status: 400,
          label: "判定が無い値",
          call: post((s) => s.seed.V2W, { ...answer, grade: "z" }),
        },
        {
          status: 401,
          label: "鍵なし",
          call: post((s) => s.seed.V2W, answer, NO_COOKIE),
        },
        {
          status: 403,
          label: "オリジンが違う",
          call: post((s) => s.seed.V2W, answer, OTHER_ORIGIN),
        },
        { status: 404, label: "無い語", call: post(() => MISSING_ID, answer) },
        {
          status: 409,
          label: "期日の先の V4",
          call: post((s) => s.seed.V4W, answer),
        },
      ];
    })(),
  },
  listVocabWordsForSender: {
    failure: "afterSenderKey",
    cases: (() => {
      const get = (bearer: (s: Server) => string) => (s: Server) =>
        s.routes.vocabSender.GET(
          request(s, "GET", "/api/vocab/words", {
            cookie: null,
            bearer: bearer(s),
          }),
        );
      return [
        { status: 200, label: "sharpen の鍵", call: get((s) => s.seed.KS) },
        {
          status: 401,
          label: "brain-harness の鍵",
          call: get((s) => s.seed.KB),
        },
      ];
    })(),
  },
  addVocabWordsFromSender: {
    failure: "afterSenderKey",
    cases: (() => {
      const post =
        (body: string, bearer: (s: Server) => string) => (s: Server) =>
          s.routes.vocabSender.POST(
            request(s, "POST", "/api/vocab/words", {
              cookie: null,
              origin: null,
              bearer: bearer(s),
              body,
            }),
          );
      const KS = (s: Server) => s.seed.KS;
      const items = [{ word: "zeta", meaning: "意味", example: "" }];
      return [
        { status: 200, label: "1語", call: post(json({ items }), KS) },
        { status: 400, label: "空の並び", call: post(json({ items: [] }), KS) },
        {
          status: 401,
          label: "brain-harness の鍵",
          call: post(json({ items }), (s) => s.seed.KB),
        },
        {
          status: 413,
          label: "64 KiB を超える本文",
          call: post(oversized({ items }, 64 * 1024), KS),
        },
      ];
    })(),
  },
  // ---- 思考トレ（CR-038） ----
  postThinkingTopic: {
    failure: "afterSenderKey",
    cases: (() => {
      const post =
        (body: string, bearer: (s: Server) => string) => (s: Server) =>
          s.routes.thinkingTopics.POST(
            request(s, "POST", "/api/thinking/topics", {
              cookie: null,
              origin: null,
              bearer: bearer(s),
              body,
            }),
          );
      const KS = (s: Server) => s.seed.KS;
      const topic = {
        date: "2026-12-02",
        kind: "question",
        theme: "テーマ",
        topicMd: "お題",
        answerFormatMd: "型",
        adversaryRoleMd: "反論役",
        judgeRoleMd: "評価役",
      };
      return [
        { status: 200, label: "新しい日付", call: post(json(topic), KS) },
        {
          status: 400,
          label: "無い種目",
          call: post(json({ ...topic, kind: "chat" }), KS),
        },
        {
          status: 401,
          label: "brain-harness の鍵",
          call: post(json(topic), (s) => s.seed.KB),
        },
        {
          status: 409,
          label: "v1 の後の送り直し",
          call: post(json({ ...topic, date: "2026-11-21" }), KS),
        },
        {
          status: 413,
          label: "256 KiB を超える本文",
          call: post(oversized(topic, 256 * 1024), KS),
        },
      ];
    })(),
  },
  getThinkingRecordForSender: {
    failure: "afterSenderKey",
    cases: (() => {
      const get =
        (date: string, bearer: (s: Server) => string) => (s: Server) =>
          s.routes.thinkingRecord.GET(
            request(s, "GET", `/api/thinking/records/${date}`, {
              cookie: null,
              bearer: bearer(s),
            }),
            params({ date }),
          );
      const KS = (s: Server) => s.seed.KS;
      return [
        { status: 200, label: "11-21", call: get("2026-11-21", KS) },
        {
          status: 200,
          label: "11-26（壁打ちの回）",
          call: get("2026-11-26", KS),
        },
        { status: 400, label: "形の違う日付", call: get("2026-1", KS) },
        {
          status: 401,
          label: "brain-harness の鍵",
          call: get("2026-11-21", (s) => s.seed.KB),
        },
        { status: 404, label: "無い日付", call: get("2026-10-01", KS) },
      ];
    })(),
  },
  listThinking: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "一覧",
        call: (s) =>
          s.routes.thinkingList.GET(request(s, "GET", "/api/app/thinking")),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.thinkingList.GET(
            request(s, "GET", "/api/app/thinking", NO_COOKIE),
          ),
      },
    ],
  },
  getThinking: {
    failure: "afterDeviceKey",
    cases: (() => {
      const get =
        (date: string, call: Call = {}) =>
        (s: Server) =>
          s.routes.thinking.GET(
            request(s, "GET", `/api/app/thinking/${date}`, call),
            params({ date }),
          );
      return [
        { status: 200, label: "11-21", call: get("2026-11-21") },
        { status: 200, label: "11-26（壁打ちの回）", call: get("2026-11-26") },
        { status: 401, label: "鍵なし", call: get("2026-11-21", NO_COOKIE) },
        { status: 404, label: "無い日付", call: get("2026-10-01") },
      ];
    })(),
  },
  openThinking: {
    failure: "afterDeviceKey",
    cases: (() => {
      const post =
        (date: string, call: Call = {}) =>
        (s: Server) =>
          s.routes.thinkingOpened.POST(
            request(s, "POST", `/api/app/thinking/${date}/opened`, call),
            params({ date }),
          );
      return [
        { status: 200, label: "11-22", call: post("2026-11-22") },
        { status: 401, label: "鍵なし", call: post("2026-11-22", NO_COOKIE) },
        {
          status: 403,
          label: "オリジンが違う",
          call: post("2026-11-22", OTHER_ORIGIN),
        },
        { status: 404, label: "無い日付", call: post("2026-10-01") },
      ];
    })(),
  },
  putThinkingAnswer: {
    failure: "afterDeviceKey",
    cases: (() => {
      const put =
        (date: string, step: string, body: unknown, call: Call = {}) =>
        (s: Server) =>
          s.routes.thinkingAnswer.PUT(
            request(s, "PUT", `/api/app/thinking/${date}/answers/${step}`, {
              ...call,
              body: json(body),
            }),
            params({ date, step }),
          );
      const answer = { text: "答え", confidence: 70 };
      return [
        {
          status: 200,
          label: "11-23 の v1",
          call: put("2026-11-23", "v1", answer),
        },
        {
          status: 400,
          label: "10刻みでない確信度",
          call: put("2026-11-23", "v2", { ...answer, confidence: 35 }),
        },
        {
          status: 401,
          label: "鍵なし",
          call: put("2026-11-23", "v2", answer, NO_COOKIE),
        },
        {
          status: 403,
          label: "オリジンが違う",
          call: put("2026-11-23", "v2", answer, OTHER_ORIGIN),
        },
        {
          status: 404,
          label: "無い日付",
          call: put("2026-10-01", "v1", answer),
        },
        {
          status: 409,
          label: "反論の前の v2",
          call: put("2026-11-23", "v2", answer),
        },
      ];
    })(),
  },
  putThinkingWeakness: {
    failure: "afterDeviceKey",
    cases: (() => {
      const put =
        (date: string, body: unknown, call: Call = {}) =>
        (s: Server) =>
          s.routes.thinkingWeakness.PUT(
            request(s, "PUT", `/api/app/thinking/${date}/weakness`, {
              ...call,
              body: json(body),
            }),
            params({ date }),
          );
      const body = { text: "根拠を数で示さない" };
      return [
        { status: 200, label: "11-24", call: put("2026-11-24", body) },
        { status: 400, label: "空", call: put("2026-11-24", { text: "" }) },
        {
          status: 401,
          label: "鍵なし",
          call: put("2026-11-24", body, NO_COOKIE),
        },
        {
          status: 403,
          label: "オリジンが違う",
          call: put("2026-11-24", body, OTHER_ORIGIN),
        },
        { status: 404, label: "無い日付", call: put("2026-10-01", body) },
        { status: 409, label: "評価の前", call: put("2026-11-21", body) },
      ];
    })(),
  },
  retryThinkingRun: {
    failure: "afterDeviceKey",
    cases: (() => {
      const post =
        (date: string, body: unknown, call: Call = {}) =>
        (s: Server) =>
          s.routes.thinkingRetry.POST(
            request(s, "POST", `/api/app/thinking/${date}/retry`, {
              ...call,
              body: json(body),
            }),
            params({ date }),
          );
      const body = { step: "adversary" };
      return [
        { status: 200, label: "11-25 の反論", call: post("2026-11-25", body) },
        {
          status: 400,
          label: "無い段",
          call: post("2026-11-25", { step: "v3" }),
        },
        {
          status: 401,
          label: "鍵なし",
          call: post("2026-11-25", body, NO_COOKIE),
        },
        {
          status: 403,
          label: "オリジンが違う",
          call: post("2026-11-25", body, OTHER_ORIGIN),
        },
        { status: 404, label: "無い日付", call: post("2026-10-01", body) },
        {
          status: 409,
          label: "失敗していない",
          call: post("2026-11-21", body),
        },
      ];
    })(),
  },
  postThinkingTurn: {
    failure: "afterDeviceKey",
    cases: (() => {
      const post =
        (date: string, body: unknown, call: Call = {}) =>
        (s: Server) =>
          s.routes.thinkingTurns.POST(
            request(s, "POST", `/api/app/thinking/${date}/turns`, {
              ...call,
              body: json(body),
            }),
            params({ date }),
          );
      const body = { text: "私の考え" };
      return [
        { status: 200, label: "11-26 の発言", call: post("2026-11-26", body) },
        { status: 400, label: "空", call: post("2026-11-26", { text: "" }) },
        {
          status: 401,
          label: "鍵なし",
          call: post("2026-11-26", body, NO_COOKIE),
        },
        {
          status: 403,
          label: "オリジンが違う",
          call: post("2026-11-26", body, OTHER_ORIGIN),
        },
        { status: 404, label: "無い日付", call: post("2026-10-01", body) },
        {
          status: 409,
          label: "今までの回",
          call: post("2026-11-21", body),
        },
      ];
    })(),
  },
  postThinkingTimer: {
    failure: "afterDeviceKey",
    cases: (() => {
      const post =
        (date: string, body: unknown, call: Call = {}) =>
        (s: Server) =>
          s.routes.thinkingTimer.POST(
            request(s, "POST", `/api/app/thinking/${date}/timer`, {
              ...call,
              body: json(body),
            }),
            params({ date }),
          );
      const body = { action: "pause" };
      return [
        { status: 200, label: "11-26 の中断", call: post("2026-11-26", body) },
        {
          status: 400,
          label: "無い操作",
          call: post("2026-11-26", { action: "stop" }),
        },
        {
          status: 401,
          label: "鍵なし",
          call: post("2026-11-26", body, NO_COOKIE),
        },
        {
          status: 403,
          label: "オリジンが違う",
          call: post("2026-11-26", body, OTHER_ORIGIN),
        },
        { status: 404, label: "無い日付", call: post("2026-10-01", body) },
        {
          status: 409,
          label: "今までの回",
          call: post("2026-11-21", body),
        },
      ];
    })(),
  },
  // ---- Books（CR-036） ----
  postBooksList: {
    failure: "afterSenderKey",
    cases: (() => {
      const post =
        (body: string, bearer: (s: Server) => string) => (s: Server) =>
          s.routes.booksForSender.POST(
            request(s, "POST", "/api/books", {
              cookie: null,
              origin: null,
              bearer: bearer(s),
              body,
            }),
          );
      const KS = (s: Server) => s.seed.KS;
      const list = {
        month: "2026-12",
        groups: [
          {
            lane: "en",
            theme: "現在形",
            candidates: [
              {
                id: "c1",
                title: "English Grammar",
                kind: "book",
                reasonMd: "理由",
              },
            ],
          },
        ],
      };
      return [
        { status: 200, label: "2026-12 の一覧", call: post(json(list), KS) },
        {
          status: 400,
          label: "まとまりが0件",
          call: post(json({ ...list, groups: [] }), KS),
        },
        {
          status: 401,
          label: "brain-harness の鍵",
          call: post(json(list), (s) => s.seed.KB),
        },
        {
          status: 413,
          label: "256 KiB を超える本文",
          call: post(oversized(list, 256 * 1024), KS),
        },
      ];
    })(),
  },
  getBooksSelections: {
    failure: "afterSenderKey",
    cases: (() => {
      const get =
        (month: string, bearer: (s: Server) => string) => (s: Server) =>
          s.routes.booksSelections.GET(
            request(s, "GET", `/api/books/${month}/selections`, {
              cookie: null,
              bearer: bearer(s),
            }),
            params({ month }),
          );
      const KS = (s: Server) => s.seed.KS;
      return [
        { status: 200, label: "2026-11", call: get("2026-11", KS) },
        { status: 400, label: "形の違う月", call: get("2026-13", KS) },
        {
          status: 401,
          label: "brain-harness の鍵",
          call: get("2026-11", (s) => s.seed.KB),
        },
        { status: 404, label: "無い月", call: get("2026-10", KS) },
      ];
    })(),
  },
  listBooksMonths: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "月の一覧",
        call: (s) => s.routes.books.GET(request(s, "GET", "/api/app/books")),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.books.GET(request(s, "GET", "/api/app/books", NO_COOKIE)),
      },
    ],
  },
  getBooksList: {
    failure: "afterDeviceKey",
    cases: (() => {
      const get =
        (id: (s: Server) => number, call: Call = {}) =>
        (s: Server) =>
          s.routes.booksList.GET(
            request(s, "GET", `/api/app/books/${id(s)}`, call),
            params({ contentId: String(id(s)) }),
          );
      return [
        { status: 200, label: "B1", call: get((s) => s.seed.B1) },
        {
          status: 401,
          label: "鍵なし",
          call: get((s) => s.seed.B1, NO_COOKIE),
        },
        { status: 404, label: "無い一覧", call: get(() => MISSING_ID) },
      ];
    })(),
  },
  setBookSelection: {
    failure: "afterDeviceKey",
    cases: (() => {
      const put =
        (
          id: (s: Server) => number,
          candidateId: string,
          body: unknown,
          call: Call = {},
        ) =>
        (s: Server) =>
          s.routes.bookSelection.PUT(
            request(
              s,
              "PUT",
              `/api/app/books/${id(s)}/candidates/${candidateId}/selection`,
              { ...call, body: json(body) },
            ),
            params({ contentId: String(id(s)), candidateId }),
          );
      const B1 = (s: Server) => s.seed.B1;
      const read = { selection: "read" };
      return [
        { status: 200, label: "b1 を読む", call: put(B1, "b1", read) },
        {
          status: 400,
          label: "無い選択",
          call: put(B1, "b1", { selection: "maybe" }),
        },
        { status: 401, label: "鍵なし", call: put(B1, "b1", read, NO_COOKIE) },
        {
          status: 403,
          label: "オリジンが違う",
          call: put(B1, "b1", read, OTHER_ORIGIN),
        },
        { status: 404, label: "無い候補", call: put(B1, "zz", read) },
      ];
    })(),
  },
  // ---- 知らせ（CR-033） ----
  postNotices: {
    failure: "afterSenderKey",
    cases: (() => {
      const post =
        (body: string, bearer: (s: Server) => string) => (s: Server) =>
          s.routes.noticesForSender.POST(
            request(s, "POST", "/api/notices", {
              cookie: null,
              origin: null,
              bearer: bearer(s),
              body,
            }),
          );
      const KV = (s: Server) => s.seed.KV;
      const item = { slug: "kev-1", kind: "alert", title: "要対応 KEV" };
      return [
        {
          status: 200,
          label: "vuln-watch の1件",
          call: post(json({ items: [item] }), KV),
        },
        {
          status: 400,
          label: "空の並び",
          call: post(json({ items: [] }), KV),
        },
        {
          status: 401,
          label: "brain-harness の鍵",
          call: post(json({ items: [item] }), (s) => s.seed.KB),
        },
        {
          status: 413,
          label: "1 MiB を超える本文",
          call: post(oversized({ items: [item] }, 1024 * 1024), KV),
        },
      ];
    })(),
  },
  listNotices: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "一覧",
        call: (s) =>
          s.routes.notices.GET(request(s, "GET", "/api/app/notices")),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.notices.GET(
            request(s, "GET", "/api/app/notices", NO_COOKIE),
          ),
      },
    ],
  },
  getNotice: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "N1",
        call: (s) =>
          s.routes.notice.GET(
            request(s, "GET", `/api/app/notices/${s.seed.N1}`),
            params({ contentId: String(s.seed.N1) }),
          ),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.notice.GET(
            request(s, "GET", `/api/app/notices/${s.seed.N1}`, NO_COOKIE),
            params({ contentId: String(s.seed.N1) }),
          ),
      },
      {
        status: 404,
        label: "無い知らせ",
        call: (s) =>
          s.routes.notice.GET(
            request(s, "GET", `/api/app/notices/${MISSING_ID}`),
            params({ contentId: String(MISSING_ID) }),
          ),
      },
    ],
  },
  // ---- メモの続き（CR-032） ----
  listConversationCaptures: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "C1 の書き残しとメモの続き",
        call: (s) =>
          s.routes.conversationCaptures.GET(
            request(s, "GET", `/api/app/conversations/${s.seed.C1}/captures`),
            params({ conversationId: String(s.seed.C1) }),
          ),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.conversationCaptures.GET(
            request(
              s,
              "GET",
              `/api/app/conversations/${s.seed.C1}/captures`,
              NO_COOKIE,
            ),
            params({ conversationId: String(s.seed.C1) }),
          ),
      },
      {
        status: 404,
        label: "無い会話",
        call: (s) =>
          s.routes.conversationCaptures.GET(
            request(s, "GET", `/api/app/conversations/${MISSING_ID}/captures`),
            params({ conversationId: String(MISSING_ID) }),
          ),
      },
    ],
  },
  putMemoRestatement: {
    failure: "afterDeviceKey",
    cases: (() => {
      const put =
        (id: (s: Server) => number, body: unknown, call: Call = {}) =>
        (s: Server) =>
          s.routes.memoRestatement.PUT(
            request(s, "PUT", `/api/app/memo-followups/${id(s)}/restatement`, {
              ...call,
              body: json(body),
            }),
            params({ captureId: String(id(s)) }),
          );
      const M1 = (s: Server) => s.seed.M1;
      return [
        {
          status: 200,
          label: "M1 を言い直す",
          call: put(M1, { text: "自分の言葉" }),
        },
        { status: 400, label: "空の本文", call: put(M1, {}) },
        {
          status: 401,
          label: "鍵なし",
          call: put(M1, { noConcept: true }, NO_COOKIE),
        },
        {
          status: 403,
          label: "オリジンが違う",
          call: put(M1, { noConcept: true }, OTHER_ORIGIN),
        },
        {
          status: 404,
          label: "無い番号",
          call: put(() => MISSING_ID, { noConcept: true }),
        },
        {
          status: 409,
          label: "完了した M4",
          call: put((s) => s.seed.M4, { noConcept: true }),
        },
      ];
    })(),
  },
  putMemoCandidates: {
    failure: "afterSenderKey",
    cases: memoSenderCases(
      "candidates",
      { candidates: ["候補"] },
      { candidates: [] },
      (s) => s.seed.M3,
      (s) => s.seed.M4,
    ),
  },
  putMemoRecall: {
    failure: "afterSenderKey",
    cases: memoSenderCases(
      "recall",
      {
        recalls: [{ text: "想起", connection: "", source: "" }],
        draftMd: "下書き",
      },
      { recalls: "x", draftMd: null },
      (s) => s.seed.M2,
      (s) => s.seed.M3,
    ),
  },
  listMemoRestatements: {
    failure: "afterSenderKey",
    cases: (() => {
      const get = (bearer: (s: Server) => string) => (s: Server) =>
        s.routes.memoRestatements.GET(
          request(s, "GET", "/api/captures/restatements", {
            cookie: null,
            bearer: bearer(s),
          }),
        );
      return [
        {
          status: 200,
          label: "brain-capture の鍵",
          call: get((s) => s.seed.KC),
        },
        {
          status: 401,
          label: "brain-harness の鍵",
          call: get((s) => s.seed.KB),
        },
      ];
    })(),
  },
  markMemoRestatementsTaken: {
    failure: "afterSenderKey",
    cases: (() => {
      const post =
        (body: string, bearer: (s: Server) => string) => (s: Server) =>
          s.routes.memoRestatementsTaken.POST(
            request(s, "POST", "/api/captures/restatements/taken", {
              cookie: null,
              origin: null,
              bearer: bearer(s),
              body,
            }),
          );
      const KC = (s: Server) => s.seed.KC;
      return [
        { status: 200, label: "M2", call: post(json({ captureIds: [1] }), KC) },
        {
          status: 400,
          label: "空の並び",
          call: post(json({ captureIds: [] }), KC),
        },
        {
          status: 401,
          label: "brain-harness の鍵",
          call: post(json({ captureIds: [1] }), (s) => s.seed.KB),
        },
        {
          status: 413,
          label: "16 KiB を超える本文",
          call: post(oversized({ captureIds: [1] }, 16 * 1024), KC),
        },
      ];
    })(),
  },
  // ---- 本質（CR-026） ----
  listEssenceSets: {
    failure: "afterDeviceKey",
    cases: listCases(
      (s, call, query) =>
        s.routes.essenceSets.GET(
          request(s, "GET", `/api/app/essence/sets${query}`, call),
        ),
      "",
    ),
  },
  getEssenceSet: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "V1（完了済み、4コマあり）",
        call: (s) =>
          s.routes.essenceSet.GET(
            request(s, "GET", `/api/app/essence/sets/${s.seed.V1}`),
            params({ contentId: String(s.seed.V1) }),
          ),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.essenceSet.GET(
            request(s, "GET", `/api/app/essence/sets/${s.seed.V2}`, NO_COOKIE),
            params({ contentId: String(s.seed.V2) }),
          ),
      },
      {
        status: 404,
        label: "英語の教材の内容ID",
        call: (s) =>
          s.routes.essenceSet.GET(
            request(s, "GET", `/api/app/essence/sets/${s.seed.E1}`),
            params({ contentId: String(s.seed.E1) }),
          ),
      },
    ],
  },
  getEssenceImage: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "V1 の4コマ",
        call: (s) =>
          s.routes.essenceImage.GET(
            request(s, "GET", `/api/app/essence/sets/${s.seed.V1}/image`),
            params({ contentId: String(s.seed.V1) }),
          ),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.essenceImage.GET(
            request(
              s,
              "GET",
              `/api/app/essence/sets/${s.seed.V1}/image`,
              NO_COOKIE,
            ),
            params({ contentId: String(s.seed.V1) }),
          ),
      },
      {
        status: 404,
        label: "4コマの無い V2",
        call: (s) =>
          s.routes.essenceImage.GET(
            request(s, "GET", `/api/app/essence/sets/${s.seed.V2}/image`),
            params({ contentId: String(s.seed.V2) }),
          ),
      },
    ],
  },
  putEssenceAnswer: {
    failure: "afterDeviceKey",
    cases: (() => {
      const answer =
        (contentId: (s: Server) => number, body: unknown, call: Call = {}) =>
        (s: Server) =>
          s.routes.essenceAnswer.PUT(
            request(s, "PUT", `/api/app/essence/sets/${contentId(s)}/answer`, {
              ...call,
              body: json(body),
            }),
            params({ contentId: String(contentId(s)) }),
          );
      const answers = { answers: [{ no: 1, answer: "数えて比べる" }] };
      return [
        {
          status: 200,
          label: "V2 を完了",
          call: answer((s) => s.seed.V2, answers),
        },
        {
          status: 400,
          label: "answers が空",
          call: answer((s) => s.seed.V2, { answers: [] }),
        },
        {
          status: 401,
          label: "鍵なし",
          call: answer((s) => s.seed.V2, answers, NO_COOKIE),
        },
        {
          status: 403,
          label: "オリジンが違う",
          call: answer((s) => s.seed.V2, answers, OTHER_ORIGIN),
        },
        {
          status: 404,
          label: "無い教材",
          call: answer(() => MISSING_ID, answers),
        },
      ];
    })(),
  },
  putEssenceImage: {
    failure: "afterSenderKey",
    cases: (() => {
      const put =
        (
          date: (s: Server) => string,
          body: Uint8Array,
          type: string,
          bearer: (s: Server) => string,
        ) =>
        (s: Server) =>
          s.routes.learningImage.PUT(
            new Request(
              `${ORIGIN}/api/learning/sets/${date(s)}/image?lane=liberal`,
              {
                method: "PUT",
                headers: {
                  authorization: `Bearer ${bearer(s)}`,
                  "content-type": type,
                },
                body: new Blob([new Uint8Array(body)]),
              },
            ),
            params({ date: date(s) }),
          );
      const KS = (s: Server) => s.seed.KS;
      const V2_DATE = (s: Server) => s.seed.V2_DATE;
      return [
        {
          status: 200,
          label: "V2 の日付の JPEG",
          call: put(V2_DATE, JPEG_BYTES, "image/jpeg", KS),
        },
        {
          status: 400,
          label: "種類が GIF",
          call: put(V2_DATE, JPEG_BYTES, "image/gif", KS),
        },
        {
          status: 401,
          label: "brain-harness の鍵",
          call: put(V2_DATE, JPEG_BYTES, "image/jpeg", (s) => s.seed.KB),
        },
        {
          status: 404,
          label: "本質のセットの無い日付",
          call: put(() => "2020-01-01", JPEG_BYTES, "image/jpeg", KS),
        },
        {
          status: 413,
          label: "2 MiB を超える画像",
          call: put(
            V2_DATE,
            new Uint8Array(ESSENCE_IMAGE_LIMIT_BYTES + 1).fill(0xff),
            "image/jpeg",
            KS,
          ),
        },
      ];
    })(),
  },
  putEssenceGrading: {
    failure: "afterSenderKey",
    cases: (() => {
      const put =
        (
          date: (s: Server) => string,
          body: string,
          bearer: (s: Server) => string,
        ) =>
        (s: Server) =>
          s.routes.learningGrading.PUT(
            request(s, "PUT", `/api/learning/sets/${date(s)}/grading`, {
              cookie: null,
              origin: null,
              bearer: bearer(s),
              body,
            }),
            params({ date: date(s) }),
          );
      const KS = (s: Server) => s.seed.KS;
      const V1_DATE = (s: Server) => s.seed.V1_DATE;
      const grading = {
        lane: "liberal",
        grades: [
          { no: 1, grade: "o", feedbackMd: "数える判断と理由の両方あり。" },
        ],
      };
      return [
        {
          status: 200,
          label: "V1 の採点",
          call: put(V1_DATE, json(grading), KS),
        },
        {
          status: 400,
          label: "grade が q",
          call: put(
            V1_DATE,
            json({
              ...grading,
              grades: [{ no: 1, grade: "q", feedbackMd: "" }],
            }),
            KS,
          ),
        },
        {
          status: 401,
          label: "brain-harness の鍵",
          call: put(V1_DATE, json(grading), (s) => s.seed.KB),
        },
        {
          status: 404,
          label: "本質のセットの無い日付",
          call: put(() => "2020-01-01", json(grading), KS),
        },
        {
          status: 413,
          label: "64 KiB を超える本文",
          call: put(
            V1_DATE,
            oversized(grading, ESSENCE_GRADING_LIMIT_BYTES),
            KS,
          ),
        },
      ];
    })(),
  },
  getEnglishResult: {
    failure: "afterSenderKey",
    cases: senderReadCases("result"),
  },
  listDesignEntries: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "DE1 がある",
        call: (s) =>
          s.routes.designEntries.GET(
            request(s, "GET", "/api/app/designs/entries"),
          ),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.designEntries.GET(
            request(s, "GET", "/api/app/designs/entries", NO_COOKIE),
          ),
      },
    ],
  },
  getDesignEntry: {
    failure: "afterDeviceKey",
    cases: (() => {
      const get =
        (id: (s: Server) => string, call: Call = {}) =>
        (s: Server) =>
          s.routes.designEntry.GET(
            request(s, "GET", `/api/app/designs/entries/${id(s)}`, call),
            params({ entryId: id(s) }),
          );
      const DE1 = (s: Server) => String(s.seed.DE1);
      return [
        { status: 200, label: "DE1", call: get(DE1) },
        { status: 401, label: "鍵なし", call: get(DE1, NO_COOKIE) },
        { status: 404, label: "無い番号", call: get(() => String(MISSING_ID)) },
      ];
    })(),
  },
  getDesignEntryScreenshot: {
    failure: "afterDeviceKey",
    cases: (() => {
      const get =
        (id: (s: Server) => string, call: Call = {}) =>
        (s: Server) =>
          s.routes.designEntryScreenshot.GET(
            request(
              s,
              "GET",
              `/api/app/designs/entries/${id(s)}/screenshot`,
              call,
            ),
            params({ entryId: id(s) }),
          );
      const DE1 = (s: Server) => String(s.seed.DE1);
      return [
        { status: 200, label: "DE1 の画像", call: get(DE1) },
        { status: 401, label: "鍵なし", call: get(DE1, NO_COOKIE) },
        { status: 404, label: "無い番号", call: get(() => String(MISSING_ID)) },
      ];
    })(),
  },
  putDesignEntry: {
    failure: "afterSenderKey",
    cases: (() => {
      const put =
        (key: string, body: string, bearer: (s: Server) => string) =>
        (s: Server) =>
          s.routes.designEntryPut.PUT(
            request(s, "PUT", `/api/designs/entries/${key}`, {
              cookie: null,
              origin: null,
              bearer: bearer(s),
              body,
            }),
            params({ entryKey: key }),
          );
      const KT = (s: Server) => s.seed.KT;
      const entry = {
        source: "vogue",
        url: "https://contract.example/b",
        title: "Contract B",
        kind: "gallery",
        tastes: [{ key: "swiss", name: "スイス" }],
        summary: "格子",
        parts: [],
      };
      return [
        {
          status: 201,
          label: "新しい件",
          call: put("contract-b", json(entry), KT),
        },
        {
          status: 200,
          label: "同じ件の送り直し",
          call: put("contract-b", json(entry), KT),
        },
        {
          status: 400,
          label: "知らない種類",
          call: put("contract-b", json({ ...entry, kind: "page" }), KT),
        },
        {
          status: 401,
          label: "sharpen の鍵",
          call: put("contract-b", json(entry), (s) => s.seed.KS),
        },
        {
          status: 404,
          label: "無い本人のリンク",
          call: put(
            `nexus-${MISSING_ID}`,
            json({ ...entry, source: "nexus", designId: MISSING_ID }),
            KT,
          ),
        },
        {
          status: 413,
          label: "512 KiB を超える本文",
          call: put("contract-b", oversized(entry, 512 * 1024), KT),
        },
      ];
    })(),
  },
  listDesignParts: {
    failure: "afterDeviceKey",
    cases: [
      {
        status: 200,
        label: "hero がある",
        call: (s) =>
          s.routes.designParts.GET(request(s, "GET", "/api/app/designs/parts")),
      },
      {
        status: 401,
        label: "鍵なし",
        call: (s) =>
          s.routes.designParts.GET(
            request(s, "GET", "/api/app/designs/parts", NO_COOKIE),
          ),
      },
    ],
  },
  getDesignPartImage: {
    failure: "afterDeviceKey",
    cases: (() => {
      const get =
        (partKey: string, position: string, call: Call = {}) =>
        (s: Server) =>
          s.routes.designPartImage.GET(
            request(
              s,
              "GET",
              `/api/app/designs/parts/${partKey}/examples/${position}/image`,
              call,
            ),
            params({ partKey, position }),
          );
      return [
        { status: 200, label: "hero の1枚目", call: get("hero", "1") },
        { status: 401, label: "鍵なし", call: get("hero", "1", NO_COOKIE) },
        { status: 404, label: "無い番号", call: get("hero", "2") },
      ];
    })(),
  },
  putDesignPart: {
    failure: "afterSenderKey",
    cases: (() => {
      const put =
        (key: string, body: string, bearer: (s: Server) => string) =>
        (s: Server) =>
          s.routes.designPartPut.PUT(
            request(s, "PUT", `/api/designs/parts/${key}`, {
              cookie: null,
              origin: null,
              bearer: bearer(s),
              body,
            }),
            params({ partKey: key }),
          );
      const KT = (s: Server) => s.seed.KT;
      const part = {
        nameJa: "料金表",
        nameEn: "pricing table",
        description: "プランを並べる",
        group: "section",
        order: 9,
        examples: [
          {
            entryKey: "contract-a",
            title: "Contract A",
            url: "https://contract.example/a",
            image: { type: "image/jpeg", base64: "/9j/2Q==" },
          },
        ],
      };
      return [
        {
          status: 201,
          label: "新しいパーツ",
          call: put("pricing", json(part), KT),
        },
        {
          status: 200,
          label: "同じパーツの送り直し",
          call: put("pricing", json(part), KT),
        },
        {
          status: 400,
          label: "知らないまとまり",
          call: put("pricing", json({ ...part, group: "page" }), KT),
        },
        {
          status: 401,
          label: "sharpen の鍵",
          call: put("pricing", json(part), (s) => s.seed.KS),
        },
        {
          status: 413,
          label: "2.5 MiB を超える本文",
          call: put("pricing", oversized(part, 2560 * 1024), KT),
        },
      ];
    })(),
  },
};

function stateCases(name: "read" | "saved", field: string): Case[] {
  const put =
    (contentId: (s: Server) => number, body: unknown, call: Call = {}) =>
    (s: Server) => {
      const route = name === "read" ? s.routes.read : s.routes.saved;
      return route.PUT(
        request(s, "PUT", `/api/app/contents/${contentId(s)}/${name}`, {
          ...call,
          body: json(body),
        }),
        params({ contentId: String(contentId(s)) }),
      );
    };
  const A1 = (s: Server) => s.seed.A1;
  return [
    {
      status: 200,
      label: `A1 の ${field} を真に`,
      call: put(A1, { [field]: true }),
    },
    {
      status: 400,
      label: `${field} が真偽値でない`,
      call: put(A1, { [field]: "yes" }),
    },
    {
      status: 401,
      label: "鍵なし",
      call: put(A1, { [field]: true }, NO_COOKIE),
    },
    {
      status: 403,
      label: "オリジンが違う",
      call: put(A1, { [field]: true }, OTHER_ORIGIN),
    },
    {
      status: 404,
      label: "無い内容",
      call: put(() => MISSING_ID, { [field]: true }),
    },
  ];
}

function listCases(
  get: (s: Server, call: Call, query: string) => Promise<Response>,
  base: string,
): Case[] {
  return [
    { status: 200, label: "最初のページ", call: (s) => get(s, {}, base) },
    {
      status: 400,
      label: "limit が 51",
      call: (s) => get(s, {}, `${base}?limit=51`),
    },
    { status: 401, label: "鍵なし", call: (s) => get(s, NO_COOKIE, base) },
  ];
}

function replyActionCases(action: "retry" | "stop" | "dismiss"): Case[] {
  const post =
    (messageId: (s: Server) => number, call: Call = {}) =>
    (s: Server) =>
      s.routes[action].POST(
        request(s, "POST", `/api/app/messages/${messageId(s)}/${action}`, {
          ...call,
          body: "{}",
        }),
        params({ messageId: String(messageId(s)) }),
      );
  const failed = (s: Server) => s.seed.failedReply;
  return [
    { status: 200, label: "失敗した応答", call: post(failed) },
    { status: 401, label: "鍵なし", call: post(failed, NO_COOKIE) },
    { status: 403, label: "オリジンが違う", call: post(failed, OTHER_ORIGIN) },
    { status: 404, label: "無い発言", call: post(() => MISSING_ID) },
  ];
}

// メモの続きの配信元の送信（CR-032）。200、400、401、404、409、413 を起こす。
function memoSenderCases(
  kind: "candidates" | "recall",
  good: unknown,
  bad: unknown,
  ok: (s: Server) => number,
  wrongStage: (s: Server) => number,
): Case[] {
  const put =
    (id: (s: Server) => number, body: string, bearer: (s: Server) => string) =>
    (s: Server) => {
      const route =
        kind === "candidates" ? s.routes.memoCandidates : s.routes.memoRecall;
      return route.PUT(
        request(s, "PUT", `/api/captures/${id(s)}/${kind}`, {
          cookie: null,
          origin: null,
          bearer: bearer(s),
          body,
        }),
        params({ captureId: String(id(s)) }),
      );
    };
  const KC = (s: Server) => s.seed.KC;
  return [
    { status: 200, label: "段の合う番号", call: put(ok, json(good), KC) },
    { status: 400, label: "形の違う本文", call: put(ok, json(bad), KC) },
    {
      status: 401,
      label: "brain-harness の鍵",
      call: put(ok, json(good), (s) => s.seed.KB),
    },
    {
      status: 404,
      label: "無い番号",
      call: put(() => MISSING_ID, json(good), KC),
    },
    {
      status: 409,
      label: "段の違う番号",
      call: put(wrongStage, json(good), KC),
    },
    {
      status: 413,
      label: "64 KiB を超える本文",
      call: put(ok, oversized(good as Record<string, unknown>, 64 * 1024), KC),
    },
  ];
}

function senderReadCases(kind: "set" | "result"): Case[] {
  const get =
    (date: (s: Server) => string, bearer: (s: Server) => string | null) =>
    (s: Server) => {
      const suffix = kind === "set" ? "" : "/result";
      const path = `/api/learning/sets/${date(s)}${suffix}?lane=en`;
      const route =
        kind === "set" ? s.routes.learningSet : s.routes.learningResult;
      return route.GET(
        request(s, "GET", path, { cookie: null, bearer: bearer(s) }),
        params({ date: date(s) }),
      );
    };
  const KS = (s: Server) => s.seed.KS;
  // セットは E1、答えは完了済みの E2 を読む。
  const found = (s: Server) =>
    kind === "set" ? s.seed.E1_DATE : s.seed.E2_DATE;
  return [
    { status: 200, label: "届いた日付", call: get(found, KS) },
    { status: 400, label: "date の形が違う", call: get(() => "abc", KS) },
    {
      status: 401,
      label: "brain-harness の鍵",
      call: get(found, (s) => s.seed.KB),
    },
    {
      status: 404,
      label: "セットの無い日付",
      call: get(() => "2020-01-01", KS),
    },
  ];
}

// ---- テスト ----

let server: Server;

beforeAll(async () => {
  for (const name of ENV_NAMES) savedEnv[name] = process.env[name];
  // 共通の前提: 日本時間の今を 2026-12-01 08:00 にする（タイマーは本物のまま）。
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  server = await startServer();
});

afterAll(() => {
  for (const s of servers) stopServer(s);
  vi.useRealTimers();
  for (const name of ENV_NAMES) {
    if (savedEnv[name] === undefined) delete process.env[name];
    else process.env[name] = savedEnv[name];
  }
});

describe("TC102 全ての operation の応答が openapi.yaml に合う（DD-04 1章 実装との一致、DD-04 3.4、ADR-021）", () => {
  it("TC102 DD-04 2章の全ての operation（定義ファイルの全ての operationId）を確かめる", () => {
    expect([...OPERATIONS.keys()].sort()).toEqual(Object.keys(CASES).sort());
    // CR-026 で本質の6つ（listEssenceSets、getEssenceSet、putEssenceAnswer、getEssenceImage、
    // putEssenceImage、putEssenceGrading）を足した。
    // CR-031 で書き残しの3つ（postCapture、listCapturesForSender、markCapturesTaken）を足した。
    // CR-032 でメモの続きの6つを足した。
    // CR-036 で Books の5つ（postBooksList、getBooksSelections、listBooksMonths、getBooksList、
    // setBookSelection）を足した。
    // CR-038 で思考トレの8つを足した。
    // CR-043 でデザインのリンクの5つ（listDesignLinks、postDesignLink、deleteDesignLink、
    // listDesignLinksForSender、markDesignLinksAnalyzed）を足した。
    // CR-044 でデザインの解析結果の4つ（listDesignEntries、getDesignEntry、getDesignEntryScreenshot、
    // putDesignEntry）を足した。
    // CR-045 でパーツ図鑑の3つ（listDesignParts、getDesignPartImage、putDesignPart）を足した。
    // CR-046 で思考トレの壁打ちの2つ（postThinkingTurn、postThinkingTimer）を足した。
    // CR-050 で記事のアイコンから蔵に入れる5つを足した。
    expect(OPERATIONS.size).toBe(89);
    expect(OPERATIONS.get("postResearchReport")).toMatchObject({
      method: "post",
      path: "/api/research/reports",
    });
    expect(OPERATIONS.get("listResearchTopics")).toMatchObject({
      method: "get",
      path: "/api/app/research/topics",
    });
    expect(OPERATIONS.get("getResearchReport")).toMatchObject({
      method: "get",
      path: "/api/app/research/reports/{contentId}",
    });
  });

  it("TC102 定義ファイルに書いた全ての状態の番号（正常、4xx、500）を、どの operation でも起こして確かめる", () => {
    for (const [operationId, operation] of OPERATIONS) {
      const exercised = new Set(
        (CASES[operationId]?.cases ?? []).map((c) => String(c.status)),
      );
      exercised.add("500");
      expect(
        [...exercised].sort(),
        `${operationId} で起こす状態の番号`,
      ).toEqual(Object.keys(operation.responses).sort());
    }
  });

  it("TC102 照合は、定義ファイルに合わない本文を断る（照合が空振りしていないこと）", () => {
    const home = OPERATIONS.get("getHome")?.responses["200"].content as
      JsonObject | undefined;
    const homeSchema = (home?.["application/json"] as JsonObject).schema;
    expect(validatorFor(homeSchema)({})).toBe(false);
    expect(
      validatorFor({ $ref: "#/components/schemas/Error" })({
        error: { code: "teapot", message: "x", messageId: "MSG-019" },
      }),
    ).toBe(false);
    expect(
      validatorFor({ $ref: "#/components/schemas/Error" })({
        error: { code: "internal", message: "x", messageId: "MSG-019" },
      }),
    ).toBe(true);
  });

  for (const operationId of OPERATIONS.keys()) {
    const entry = CASES[operationId];
    if (entry === undefined) continue;

    it(`TC102 ${operationId} の正常の応答と 4xx の応答の本文が schema に合い、状態の番号が定義ファイルにある`, async () => {
      for (const c of entry.cases) {
        const response = await c.call(server);
        expect(response.status, `${operationId}（${c.label}）`).toBe(c.status);
        await expectContract(operationId, response);
      }
    });

    it(`TC102 ${operationId} に DB の失敗を差し込むと 500 で、本文が schema に合う${
      operationId === "streamReply" ? "（送り始める前の失敗）" : ""
    }`, async () => {
      const failing = await startServer();
      injectDbFailure(failing, entry.failure);
      const response = await entry.cases[0].call(failing);
      expect(response.status, `${operationId}（DB の失敗）`).toBe(500);
      await expectContract(operationId, response);
    });
  }
});
