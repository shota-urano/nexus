import type {
  DesignLink,
  DesignLinkKind,
  MarkDesignLinksAnalyzedBody,
} from "../../contracts/designs";
import type { Database } from "../db/connection";
import { toDbError } from "../db/errors";
import { inWriteTransaction } from "../db/transaction";
import {
  deleteDesignLinkRow,
  findDesignLinkById,
  findDesignLinkByUrl,
  insertDesignLinkRow,
  listDesignLinkRows,
  listPendingDesignLinkRows,
  markDesignLinkAnalyzed,
} from "../repositories/design-link";
import type { Clock } from "../shared/clock";
import { formatDateTime } from "../shared/datetime";

// デザインのリンク（DD-01 M47。DD-02 FN-065〜FN-067。CR-043）。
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
  };
}
