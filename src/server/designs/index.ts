import {
  countDesignTastes,
  DESIGN_ENTRIES_PER_LIST,
  type DesignEntryDetail,
  type DesignEntryList,
  type DesignLink,
  type DesignLinkKind,
  type DesignPartCatalog,
  type MarkDesignLinksAnalyzedBody,
  type PutDesignEntryBody,
  type PutDesignPartBody,
} from "../../contracts/designs";
import type { Database } from "../db/connection";
import { toDbError } from "../db/errors";
import { inWriteTransaction } from "../db/transaction";
import {
  findDesignEntryIdByKey,
  findDesignEntryRow,
  findDesignEntryScreenshot,
  insertDesignEntryRow,
  listDesignEntryRows,
  replaceDesignEntryRow,
} from "../repositories/design-entry";
import {
  findDesignPartImage,
  listDesignPartRows,
  upsertDesignPartRow,
} from "../repositories/design-part";
import {
  deleteDesignLinkRow,
  findDesignLinkById,
  findDesignLinkByUrl,
  insertDesignLinkRow,
  listDesignLinkRows,
  listPendingDesignLinkRows,
  markDesignLinkAnalyzed,
  markDesignLinkFromEntry,
} from "../repositories/design-link";
import type { Clock } from "../shared/clock";
import { formatDateTime } from "../shared/datetime";

// デザインのリンク（DD-01 M47。DD-02 FN-065〜FN-067。CR-043）と、
// vogue のデザインの解析結果（DD-02 FN-068、FN-069。CR-044）と、パーツ図鑑（DD-02 FN-070、FN-071。CR-045）。
// 本人が残したリンクを一覧で見せ、vogue に渡し、解析済みの印を残す。
// 内容（ENT-001）にしない。既読、保存、Inbox、検索、AI に質問の対象にしない（Q-160 の AI の案）。
// AI の実行の待ち行列（M20）と受け取りの記録（delivery）を使わない。

// 一覧で返す数（DD-04 `listDesignLinks`）。
export const DESIGN_LINKS_PER_LIST = 500;
// 一度に渡す数（BD-06 IF-021 3.1）。
export const DESIGN_LINKS_PER_READ = 100;

// `openapi.yaml` の `DesignLinkForSender`（IF-021）。
export interface DesignLinkForSender {
  designId: number;
  url: string;
  note: string;
  kind: DesignLinkKind | null;
  createdAt: string;
}

export interface Designs {
  // リンクを残す（FN-065）。`url` は確かめて前後の空白を除いた値を渡す。
  // 同じ URL が前にあれば作らずにその行を `duplicate` 真で返す（RD-03 R61）。
  add(input: { url: string; note?: string; kind?: DesignLinkKind }): {
    item: DesignLink;
    duplicate: boolean;
  };
  // 一覧（FN-066 手順 2）。
  list(): DesignLink[];
  // 消す（FN-066 手順 3）。無くても何もしない。
  remove(designId: number): void;
  // まだ解析していないリンク（FN-067 手順 2）。
  listPending(): DesignLinkForSender[];
  // 解析済みの印を残す（FN-067 手順 3）。入れた件数を返す。
  markAnalyzed(items: MarkDesignLinksAnalyzedBody["items"]): number;
  // 解析結果を件の名前で作るか置き換える（FN-068 手順 4。CR-044）。
  // 形と件の名前の組は入口（M11）で確かめてから渡す。本人のリンクが無ければ `no_link`。
  putEntry(input: {
    entryKey: string;
    body: PutDesignEntryBody;
    screenshot: { type: string; data: Uint8Array } | null;
  }): { kind: "ok"; entryId: number; created: boolean } | { kind: "no_link" };
  // 解析結果の一覧とテイストごとの数（FN-069 手順 2）。
  listEntries(): DesignEntryList;
  // 1件の詳細（FN-069 手順 3）。無ければ null。
  getEntry(entryId: number): DesignEntryDetail | null;
  // スクリーンショット（FN-069 手順 4）。無ければ null。
  getEntryScreenshot(
    entryId: number,
  ): { type: string; data: Uint8Array } | null;
  // パーツを名前で作るか置き換える（FN-070 手順 4。CR-045）。実例は全部入れ替える。
  // 形は入口（M11）で確かめ、画像は戻してから渡す。
  putPart(input: {
    partKey: string;
    body: PutDesignPartBody;
    images: { type: string; data: Uint8Array }[];
  }): { created: boolean };
  // パーツ図鑑（FN-071 手順 2）。
  listParts(): DesignPartCatalog;
  // 実例の画像（FN-071 手順 3）。無ければ null。
  getPartImage(
    partKey: string,
    position: number,
  ): { type: string; data: Uint8Array } | null;
}

export function createDesigns(deps: { db: Database; clock: Clock }): Designs {
  const { db, clock } = deps;

  return {
    add({ url, note, kind }) {
      const createdAt = formatDateTime(clock.now());
      try {
        return inWriteTransaction(db, () => {
          const existing = findDesignLinkByUrl(db, url);
          if (existing !== null) return { item: existing, duplicate: true };
          const designId = insertDesignLinkRow(db, {
            url,
            note: note?.trim() ?? "",
            kind: kind ?? null,
            createdAt,
          });
          const item = findDesignLinkById(db, designId);
          if (item === null) throw new Error("残したリンクを読めない");
          return { item, duplicate: false };
        });
      } catch (error) {
        throw toDbError(error);
      }
    },

    list() {
      try {
        return listDesignLinkRows(db, DESIGN_LINKS_PER_LIST);
      } catch (error) {
        throw toDbError(error);
      }
    },

    // リンクを消すと、そのリンクの解析結果も同じトランザクションで消える（CR-044。RD-03 R64）。
    remove(designId) {
      try {
        inWriteTransaction(db, () => deleteDesignLinkRow(db, designId));
      } catch (error) {
        throw toDbError(error);
      }
    },

    listPending() {
      try {
        return listPendingDesignLinkRows(db, DESIGN_LINKS_PER_READ).map(
          (row) => ({
            designId: row.designId,
            url: row.url,
            note: row.note,
            kind: row.kind,
            createdAt: row.createdAt,
          }),
        );
      } catch (error) {
        throw toDbError(error);
      }
    },

    markAnalyzed(items) {
      const analyzedAt = formatDateTime(clock.now());
      try {
        return inWriteTransaction(db, () =>
          items.reduce(
            (sum, item) =>
              sum +
              markDesignLinkAnalyzed(db, {
                designId: item.designId,
                analyzedAt,
                detectedKind: item.kind ?? null,
                resultNote: item.resultNote ?? null,
              }),
            0,
          ),
        );
      } catch (error) {
        throw toDbError(error);
      }
    },

    putEntry({ entryKey, body, screenshot }) {
      const now = formatDateTime(clock.now());
      const designId = body.source === "nexus" ? (body.designId ?? null) : null;
      try {
        return inWriteTransaction(db, () => {
          if (designId !== null && findDesignLinkById(db, designId) === null) {
            return { kind: "no_link" as const };
          }
          const values = {
            entryKey,
            source: body.source,
            designId,
            url: body.url,
            title: body.title,
            kind: body.kind,
            tastes: body.tastes,
            summary: body.summary,
            parts: body.parts,
            screenshot,
          };
          const existing = findDesignEntryIdByKey(db, entryKey);
          const entryId = existing ?? insertDesignEntryRow(db, values, now);
          if (existing !== null)
            replaceDesignEntryRow(db, existing, values, now);
          if (designId !== null) {
            markDesignLinkFromEntry(db, {
              designId,
              analyzedAt: now,
              detectedKind: body.kind,
              resultNote: body.summary,
            });
          }
          return { kind: "ok" as const, entryId, created: existing === null };
        });
      } catch (error) {
        throw toDbError(error);
      }
    },

    listEntries() {
      try {
        const items = listDesignEntryRows(db, DESIGN_ENTRIES_PER_LIST);
        return { items, tastes: countDesignTastes(items) };
      } catch (error) {
        throw toDbError(error);
      }
    },

    getEntry(entryId) {
      try {
        return findDesignEntryRow(db, entryId);
      } catch (error) {
        throw toDbError(error);
      }
    },

    getEntryScreenshot(entryId) {
      try {
        return findDesignEntryScreenshot(db, entryId);
      } catch (error) {
        throw toDbError(error);
      }
    },

    putPart({ partKey, body, images }) {
      const now = formatDateTime(clock.now());
      try {
        return inWriteTransaction(db, () => ({
          created: upsertDesignPartRow(
            db,
            {
              partKey,
              nameJa: body.nameJa,
              nameEn: body.nameEn,
              description: body.description,
              group: body.group,
              order: body.order,
              examples: body.examples.map((example, index) => ({
                entryKey: example.entryKey,
                title: example.title,
                url: example.url,
                image: images[index],
              })),
            },
            now,
          ),
        }));
      } catch (error) {
        throw toDbError(error);
      }
    },

    listParts() {
      try {
        return { items: listDesignPartRows(db) };
      } catch (error) {
        throw toDbError(error);
      }
    },

    getPartImage(partKey, position) {
      try {
        return findDesignPartImage(db, partKey, position);
      } catch (error) {
        throw toDbError(error);
      }
    },
  };
}
