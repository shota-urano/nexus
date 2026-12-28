import { type Database, databasePath, openDatabase } from "../db/connection";
import { toDbError } from "../db/errors";
import { assertMigrationsApplied } from "../db/migrations";
import {
  deleteSenderKey,
  findSenderByKeyHash,
  listSenderKeys,
  upsertSenderKey,
} from "../repositories/sender-key";
import type { Clock } from "../shared/clock";
import { formatDateTime } from "../shared/datetime";
import { NexusError } from "../shared/errors";
import { formatMessage } from "../shared/messages";
import { createSecret, hashSecret } from "../shared/secret";

// 配信元の鍵を作り、照合値で確かめ、取り消す（DD-01 M12。DD-02 FN-024、3章 P02 手順 1・2、P05）。
// 鍵そのものは作ったときに返すだけで、残さない。

// 配信元と、その鍵で使える連携（BD-07 4.2。NFR-014）。並びは BD-07 4.2 の並び順。
// brain-research は IF-005 だけを使える（CR-020。Q-090 の答え）。sharpen は本質の採点を返す IF-006 も使える（CR-026）。
export const SENDER_INTERFACES = {
  "brain-harness": ["IF-001"],
  // 単語の補充と語の一覧（IF-016。CR-034。V5 の答え）も同じ鍵で使う。
  // 教材の候補の一覧の受け取りと選択の提供（IF-017、IF-018。CR-036）も同じ鍵で使う。
  // 学習セットの失敗の知らせ（IF-015。CR-037）も同じ鍵で送る。
  sharpen: [
    "IF-002",
    "IF-003",
    "IF-006",
    "IF-016",
    "IF-017",
    "IF-018",
    "IF-015",
    // 思考トレのお題の受け取りと記録の提供（IF-019、IF-020。CR-038）。
    "IF-019",
    "IF-020",
  ],
  "brain-research": ["IF-005"],
  // brain-harness の書き残しを書き足す処理。書き残し（CR-049 からは /memo だけ）を読み、受け取りを返す（CR-031）。
  // メモの続きの候補と想起を送り、言い直しを読む（IF-014。CR-032）。
  // 失敗の知らせを送る（IF-015。CR-033。Q-123 の AI の案）。
  "brain-capture": ["IF-013", "IF-014", "IF-015"],
  // 脆弱性の知らせと、自身の取得の失敗を送る（IF-015。CR-033）。
  "vuln-watch": ["IF-015"],
  // software-engineer ハーネスの /se（質問で止まったとき）。
  // 知らせを送るだけ（IF-015。CR-037）。
  se: ["IF-015"],
  // 本人のデザイン集。まだ解析していないデザインのリンクを読み、解析済みの印を返す（IF-021。CR-043。Q-156 の AI の案）。
  // 解析結果を1件ずつ送る（IF-022。CR-044。Q-161 の AI の案）。
  // パーツ図鑑のパーツを1つずつ送る（IF-023。CR-045。Q-166 の AI の案）。
  vogue: ["IF-021", "IF-022", "IF-023"],
  // 蔵（Kura）の、書き残しを取りに来る処理。/kura・/try・/neta だけを読み、受け取りを返し（IF-013）、
  // 失敗の知らせを送る（IF-015）。メモの続き（IF-014）は使えない（CR-049）。
  // 記事の画面のアイコンから入れた物も同じ鍵で読む（IF-024。CR-050）。
  "kura-capture": ["IF-013", "IF-015", "IF-024"],
} as const satisfies Record<string, readonly string[]>;

export type Sender = keyof typeof SENDER_INTERFACES;
export type SenderInterface = (typeof SENDER_INTERFACES)[Sender][number];

export const SENDERS = Object.keys(SENDER_INTERFACES) as Sender[];

export function isSender(value: string): value is Sender {
  return Object.hasOwn(SENDER_INTERFACES, value);
}

export interface SenderKeyEntry {
  sender: Sender;
  issuedAt: string;
}

export interface SenderKeys {
  // 鍵を作り、置き換える（無ければ作る）。鍵を1回だけ返す（FN-024 手順 1）。
  issue(sender: string): { sender: Sender; key: string };
  // 配信元と用意した日時。鍵と照合値は返さない（FN-024 手順 2）。
  list(): SenderKeyEntry[];
  // 鍵を消す（FN-024 手順 3）。
  revoke(sender: string): void;
  // 鍵と使う連携から配信元を確かめる（P02 手順 1・2）。通らなければ null。
  verify(
    key: string | null | undefined,
    usedInterface: SenderInterface,
  ): Sender | null;
}

// 配信元の名前が値に無いときの E07（MSG-044。DD-06 2章）。
function unknownSender(): NexusError {
  return new NexusError("RULE_VIOLATION", "配信元の名前が値に無い", {
    msg: "MSG-044",
  });
}

function assertSender(sender: string): asserts sender is Sender {
  if (!isSender(sender)) throw unknownSender();
}

// MSG-044 の文言（差し込む値は、指定した名前と BD-07 4.2 の配信元の値）。
export function unknownSenderMessage(sender: string): string {
  return formatMessage("MSG-044", {
    配信元: sender,
    配信元の一覧: SENDERS.join("、"),
  });
}

export function createSenderKeys(deps: {
  db: Database;
  clock: Clock;
}): SenderKeys {
  const { db, clock } = deps;
  const withDb = <T>(fn: () => T): T => {
    try {
      return fn();
    } catch (error) {
      throw toDbError(error);
    }
  };
  return {
    issue(sender) {
      assertSender(sender);
      const key = createSecret();
      const issuedAt = formatDateTime(clock.now());
      // 照合値を確定してから鍵を返す（DD-05 5章）。
      withDb(() => upsertSenderKey(db, sender, hashSecret(key), issuedAt));
      return { sender, key };
    },
    list() {
      return withDb(() => listSenderKeys(db)).flatMap((row) =>
        isSender(row.sender)
          ? [{ sender: row.sender, issuedAt: row.issuedAt }]
          : [],
      );
    },
    revoke(sender) {
      assertSender(sender);
      withDb(() => deleteSenderKey(db, sender));
    },
    verify(key, usedInterface) {
      if (key === null || key === undefined || key === "") return null;
      const sender = withDb(() => findSenderByKeyHash(db, hashSecret(key)));
      if (sender === null || !isSender(sender)) return null;
      const allowed: readonly string[] = SENDER_INTERFACES[sender];
      return allowed.includes(usedInterface) ? sender : null;
    },
  };
}

// 管理のコマンドのプロセス（M30）が使う形。データの置き場所の DB を開き、
// マイグレーションの番号を確かめてから（DD-03 5章。違えば E17）、配信元の鍵の部品を返す。
// 使い終わったら close で DB を閉じる。
export function openSenderKeys(deps: {
  dataDir: string;
  clock: Clock;
}): SenderKeys & { close(): void } {
  const db = openDatabase(databasePath(deps.dataDir));
  try {
    assertMigrationsApplied(db);
  } catch (error) {
    db.close();
    throw toDbError(error);
  }
  return {
    ...createSenderKeys({ db, clock: deps.clock }),
    close: () => db.close(),
  };
}
