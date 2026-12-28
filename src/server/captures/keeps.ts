import { KURA_KEEP_KINDS, type KuraKeep } from "../../contracts/kura-keep";
import type { Database } from "../db/connection";
import { toDbError } from "../db/errors";
import { inWriteTransaction } from "../db/transaction";
import {
  findKuraKeep,
  insertKuraKeep,
  insertKuraKeepNote,
  listKuraKeepNotes,
  listPendingKuraKeeps,
  markKuraKeepHanded,
  markKuraKeepTaken,
  updateKuraKeep,
} from "../repositories/kura-keep";
import { findCaptureContent } from "../repositories/capture";
import type { Clock } from "../shared/clock";
import { formatDateTime } from "../shared/datetime";
import { NexusError } from "../shared/errors";
import { createSecret } from "../shared/secret";
import { type CaptureContent, CAPTURES_PER_READ, copyOf } from "./index";

// 記事の画面のアイコンから蔵に入れる（DD-01 M37。DD-02 FN-072、FN-073。CR-050）。
// `/kura` の書き残し（1回の出来事）と違い、こちらは内容ごとに「入れてあるか」と一言を持ち、変わった内容を今の姿で渡す。
// だから2回押しても1件のままで、画面はどの端末でも同じ印を出せる。AI は呼ばない。

// `openapi.yaml` の `KuraKeepForSender`（IF-024）。取り消した物は、名前と版だけを渡す。
export interface KuraKeepForSender {
  key: string;
  revision: number;
  isKept: boolean;
  keptAt: string;
  content: CaptureContent | null;
  notes: KuraKeep["notes"];
}

export interface KuraKeeps {
  get(contentId: number): KuraKeep;
  // 入れるか取り消す。今と同じなら何も変えない。置かない種類なら RULE_VIOLATION、無ければ NOT_FOUND。
  set(contentId: number, isKept: boolean): KuraKeep;
  // 一言を足す。入っていなければ（ほかの端末で取り消したなど）入れてから足す。
  addNote(contentId: number, text: string): KuraKeep;
  // まだ渡していない変更。渡した版を残す（この後の取り消しを、蔵に伝えるため）。
  listPending(): KuraKeepForSender[];
  markTaken(items: { key: string; revision: number }[]): number;
}

export function createKuraKeeps(deps: {
  db: Database;
  clock: Clock;
}): KuraKeeps {
  const { db, clock } = deps;

  const read = (contentId: number): KuraKeep => ({
    contentId,
    isKept: findKuraKeep(db, contentId)?.isKept ?? false,
    notes: listKuraKeepNotes(db, contentId),
  });

  const write = <T>(fn: (now: string) => T): T =>
    inWriteTransaction(db, () => fn(formatDateTime(clock.now())));

  // 内容があり、置く種類であることを確かめる。
  const assertKeepable = (contentId: number): void => {
    const content = findCaptureContent(db, contentId);
    if (content === null) {
      throw new NexusError("NOT_FOUND", "蔵に入れる内容が無い");
    }
    if (!(KURA_KEEP_KINDS as readonly string[]).includes(content.kind)) {
      throw new NexusError("RULE_VIOLATION", "蔵に入れる種類でない内容", {
        msg: "MSG-019",
      });
    }
  };

  const change = (contentId: number, isKept: boolean, now: string): void => {
    assertKeepable(contentId);
    const row = findKuraKeep(db, contentId);
    if (row === null) {
      if (!isKept) return;
      insertKuraKeep(db, {
        contentId,
        keepKey: createSecret().slice(0, 16),
        contentCopyJson: JSON.stringify(
          copyOf(db, { kind: "page", contentId }),
        ),
        keptAt: now,
      });
    } else if (row.isKept !== isKept) {
      updateKuraKeep(db, contentId, isKept, now);
    }
  };

  return {
    get(contentId) {
      try {
        assertKeepable(contentId);
        return read(contentId);
      } catch (error) {
        throw toDbError(error);
      }
    },

    set(contentId, isKept) {
      return write((now) => {
        change(contentId, isKept, now);
        return read(contentId);
      });
    },

    addNote(contentId, text) {
      return write((now) => {
        change(contentId, true, now);
        insertKuraKeepNote(db, contentId, text, now);
        return read(contentId);
      });
    },

    listPending() {
      return write(() =>
        listPendingKuraKeeps(db, CAPTURES_PER_READ).map((row) => {
          markKuraKeepHanded(db, row.contentId);
          return {
            key: row.keepKey,
            revision: row.revision,
            isKept: row.isKept,
            keptAt: row.keptAt,
            content: row.isKept
              ? (JSON.parse(row.contentCopyJson) as CaptureContent)
              : null,
            notes: row.isKept ? listKuraKeepNotes(db, row.contentId) : [],
          };
        }),
      );
    },

    markTaken(items) {
      return write(() =>
        items.reduce(
          (sum, { key, revision }) =>
            sum + markKuraKeepTaken(db, key, revision),
          0,
        ),
      );
    },
  };
}
