import type { CaptureKind } from "../../contracts/capture";
import type { QuestionTarget } from "../../contracts/chat";
import type { Sender } from "../auth/sender-key";
import type { Database } from "../db/connection";
import { toDbError } from "../db/errors";
import { inWriteTransaction } from "../db/transaction";
import { kindChat } from "../kinds";
import {
  conversationExists,
  findCaptureContent,
  insertCaptureRow,
  listPendingCaptureRows,
  markCaptureTaken,
} from "../repositories/capture";
import { insertMemoFollowupRow } from "../repositories/memo-followup";
import type { Clock } from "../shared/clock";
import { formatDateTime } from "../shared/datetime";
import { NexusError } from "../shared/errors";

// チャットからの書き残し（DD-01 M37。DD-02 FN-043、FN-044。CR-031）。
// 書き残しは AI に渡さず、会話の発言（ENT-008）にしない（RD-03 R30）。残した会話は、会話の中に出すために
// 書き残しの側に持つ（CR-032。Q-113 の答えの変更）。AI に渡す文脈は発言だけから作るので、書き残しは入らない。AI の実行の待ち行列（M20）を
// 呼ばない。内容の写しは、AI チャットに渡す内容と同じ組み立て（M14 の種類ごとの操作）で DB から作り、
// 端末が送った文のうち使うのは選んだ語句と文だけにする。

// 配信元ごとの、渡す書き残しの種類（BD-06 IF-013。CR-049）。どの種類も、受け持つ配信元は1つだけにする。
// ここに無い配信元には何も渡さず、受け取りも受けない。
const KINDS_BY_SENDER: Partial<Record<Sender, readonly CaptureKind[]>> = {
  "brain-capture": ["memo"],
  "kura-capture": ["kura", "try", "neta"],
};

// 一度に渡す書き残しの数（BD-06 IF-013 3.1）。
export const CAPTURES_PER_READ = 100;
// 内容の写しの文の上限（文字。写しが大きくなりすぎないように切る）。
export const CAPTURE_MATERIAL_MAX_CHARS = 20000;

// `openapi.yaml` の `CaptureContent`。
export interface CaptureContent {
  contentId: number;
  kind: string;
  title: string;
  url: string | null;
  materialMd: string;
  phrase: string | null;
  sentence: string | null;
}

// `openapi.yaml` の `Capture`（端末への応答）。
export interface CaptureSaved {
  captureId: number;
  kind: CaptureKind;
  text: string;
  createdAt: string;
  contentTitle: string | null;
}

// `openapi.yaml` の `CaptureForSender`（IF-013）。
export interface CaptureForSender {
  captureId: number;
  kind: string;
  text: string;
  createdAt: string;
  content: CaptureContent | null;
}

export interface Captures {
  // 書き残しを残す（FN-043）。`/memo` で内容が無ければ RULE_VIOLATION（MSG-054）、
  // 開いている内容か、残す会話が見つからなければ NOT_FOUND を投げる。
  add(
    kind: CaptureKind,
    text: string,
    target: QuestionTarget | null,
    conversationId?: number | null,
  ): CaptureSaved;
  // まだ渡していない書き残しのうち、その配信元が受け持つ種類（FN-044 手順 2。CR-049）。
  listPending(sender: Sender): CaptureForSender[];
  // 受け取りを残す（FN-044 手順 3）。受け持ちでない種類の番号は変えず、数えない。入れた件数を返す。
  markTaken(sender: Sender, captureIds: number[]): number;
}

function clip(text: string, max: number): string {
  const chars = [...text];
  return chars.length <= max ? text : `${chars.slice(0, max).join("")}…`;
}

// 内容の写しを作る。アイコンから蔵に入れるとき（`./keeps`。CR-050）も同じ写しを使う。
export function copyOf(db: Database, target: QuestionTarget): CaptureContent {
  const content = findCaptureContent(db, target.contentId);
  if (content === null) {
    throw new NexusError("NOT_FOUND", "書き残しに添える内容が無い");
  }
  const material =
    kindChat(content.kind).buildAnswerMaterial(db, target.contentId, target) ??
    "";
  return {
    contentId: target.contentId,
    kind: content.kind,
    title: content.title,
    url: content.url,
    materialMd: clip(material, CAPTURE_MATERIAL_MAX_CHARS),
    phrase: target.phrase ?? null,
    sentence: target.sentence ?? null,
  };
}

export function createCaptures(deps: { db: Database; clock: Clock }): Captures {
  const { db, clock } = deps;

  return {
    add(kind, text, target, conversationId = null) {
      if (kind === "memo" && target === null) {
        throw new NexusError("RULE_VIOLATION", "内容を開かずに /memo", {
          msg: "MSG-054",
        });
      }
      const createdAt = formatDateTime(clock.now());
      const bodyText = text.trim();
      try {
        return inWriteTransaction(db, () => {
          if (
            conversationId !== null &&
            !conversationExists(db, conversationId)
          ) {
            throw new NexusError("NOT_FOUND", "書き残しを残す会話が無い");
          }
          const copy = target === null ? null : copyOf(db, target);
          const captureId = insertCaptureRow(db, {
            kind,
            bodyText,
            contentId: copy?.contentId ?? null,
            contentCopyJson: copy === null ? null : JSON.stringify(copy),
            createdAt,
            conversationId,
          });
          // `/memo` は、続き（候補 → 言い直し → 想起と下書き）を候補待ちで作る（DD-02 FN-043 手順 4。CR-032）。
          if (kind === "memo") insertMemoFollowupRow(db, captureId);
          return {
            captureId,
            kind,
            text: bodyText,
            createdAt,
            contentTitle: copy?.title ?? null,
          };
        });
      } catch (error) {
        throw toDbError(error);
      }
    },

    listPending(sender) {
      const kinds = KINDS_BY_SENDER[sender] ?? [];
      try {
        return listPendingCaptureRows(db, kinds, CAPTURES_PER_READ).map(
          (row) => ({
            captureId: row.captureId,
            kind: row.kind,
            text: row.bodyText,
            createdAt: row.createdAt,
            content:
              row.contentCopyJson === null
                ? null
                : (JSON.parse(row.contentCopyJson) as CaptureContent),
          }),
        );
      } catch (error) {
        throw toDbError(error);
      }
    },

    markTaken(sender, captureIds) {
      const kinds = KINDS_BY_SENDER[sender] ?? [];
      const takenAt = formatDateTime(clock.now());
      try {
        return inWriteTransaction(db, () =>
          captureIds.reduce(
            (sum, id) => sum + markCaptureTaken(db, id, kinds, takenAt),
            0,
          ),
        );
      } catch (error) {
        throw toDbError(error);
      }
    },
  };
}
