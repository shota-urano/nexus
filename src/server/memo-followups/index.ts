import type { CaptureKind } from "../../contracts/capture";
import type {
  ConversationCapture,
  MemoFollowup,
  MemoFollowupState,
  MemoRecall,
  PutRestatementBody,
} from "../../contracts/memo-followup";
import type { Database } from "../db/connection";
import { toDbError } from "../db/errors";
import { inReadTransaction, inWriteTransaction } from "../db/transaction";
import { conversationExists } from "../repositories/capture";
import {
  findMemoFollowupRow,
  listConversationCaptureRows,
  listPendingRestatementRows,
  markRestatementTaken,
  type MemoFollowupRow,
  updateCandidates,
  updateRecall,
  updateRestatement,
} from "../repositories/memo-followup";
import type { Clock } from "../shared/clock";
import { formatDateTime } from "../shared/datetime";
import { NexusError } from "../shared/errors";

// メモの続き（DD-01 M38。DD-02 FN-045〜FN-048。CR-032）。
// AI を動かすのは brain-harness（`/memo` の M3、M5、M6）で、ここは受け取って会話の中に見せ、本人の言い直しを渡すだけ。
// 本人の言い直しは AI に渡さず、言い換えない（前後の空白だけを除く）。AI の待ち行列（M20）を呼ばない。

// 会話の中に出す書き残しの数の上限（1つの会話で足りる数）。
export const CONVERSATION_CAPTURES_LIMIT = 200;
// 一度に渡す言い直しの数。
export const RESTATEMENTS_PER_READ = 100;

// `openapi.yaml` の `MemoRestatementForSender`。
export interface MemoRestatementForSender {
  captureId: number;
  restatement: string | null;
  noConcept: boolean;
  restatedAt: string;
  memoText: string;
  contentTitle: string | null;
}

// brain-harness から受けた結果。
export type SenderOutcome =
  | { ok: true; captureId: number; state: MemoFollowupState }
  | {
      ok: false;
      reason: "not_found" | "wrong_stage" | "draft_without_concept";
    };

export interface MemoFollowups {
  // 会話の中の書き残しとメモの続き（FN-045）。会話が無ければ NOT_FOUND を投げる。
  listForConversation(conversationId: number): ConversationCapture[];
  // 言い直し（FN-046）。無ければ NOT_FOUND、段が違えば STATE_CONFLICT（MSG-057）を投げる。
  restate(captureId: number, body: PutRestatementBody): MemoFollowup;
  putCandidates(captureId: number, candidates: string[]): SenderOutcome;
  listRestatements(): MemoRestatementForSender[];
  markRestatementsTaken(captureIds: number[]): number;
  putRecall(
    captureId: number,
    recalls: MemoRecall[],
    draftMd: string | null,
  ): SenderOutcome;
}

function titleOf(row: { contentCopyJson: string | null }): string | null {
  if (row.contentCopyJson === null) return null;
  const copy = JSON.parse(row.contentCopyJson) as { title?: string };
  return copy.title ?? null;
}

function toFollowup(row: MemoFollowupRow): MemoFollowup {
  return {
    captureId: row.captureId,
    memoText: row.memoText,
    contentTitle: titleOf(row),
    createdAt: row.createdAt,
    state: row.state as MemoFollowupState,
    candidates:
      row.candidatesJson === null
        ? null
        : (JSON.parse(row.candidatesJson) as string[]),
    restatement: row.restatementText,
    noConcept: row.noConcept,
    restatementTaken: row.restatementTakenAt !== null,
    recalls:
      row.recallsJson === null
        ? null
        : (JSON.parse(row.recallsJson) as MemoRecall[]),
    draftMd: row.draftMd,
    completedAt: row.completedAt,
  };
}

export function createMemoFollowups(deps: {
  db: Database;
  clock: Clock;
}): MemoFollowups {
  const { db, clock } = deps;
  const now = () => formatDateTime(clock.now());
  const write = <T>(fn: () => T): T => {
    try {
      return inWriteTransaction(db, fn);
    } catch (error) {
      throw toDbError(error);
    }
  };

  return {
    listForConversation(conversationId) {
      try {
        return inReadTransaction(db, () => {
          if (!conversationExists(db, conversationId)) {
            throw new NexusError("NOT_FOUND", "会話が無い");
          }
          return listConversationCaptureRows(
            db,
            conversationId,
            CONVERSATION_CAPTURES_LIMIT,
          ).map((row) => ({
            captureId: row.captureId,
            kind: row.kind as CaptureKind,
            text: row.bodyText,
            createdAt: row.createdAt,
            contentTitle: titleOf(row),
            followup: row.followup === null ? null : toFollowup(row.followup),
          }));
        });
      } catch (error) {
        throw toDbError(error);
      }
    },

    restate(captureId, body) {
      return write(() => {
        const row = findMemoFollowupRow(db, captureId);
        if (row === null) {
          throw new NexusError("NOT_FOUND", "メモの続きが無い");
        }
        const editable =
          row.state === "awaiting_restatement" ||
          (row.state === "awaiting_recall" && row.restatementTakenAt === null);
        if (!editable) {
          throw new NexusError("STATE_CONFLICT", "言い直せない段", {
            msg: "MSG-057",
          });
        }
        const text = "text" in body ? body.text.trim() : null;
        updateRestatement(db, captureId, text, now());
        const updated = findMemoFollowupRow(db, captureId);
        if (updated === null) throw new NexusError("INTERNAL", "読めない");
        return toFollowup(updated);
      });
    },

    putCandidates(captureId, candidates) {
      return write((): SenderOutcome => {
        const row = findMemoFollowupRow(db, captureId);
        if (row === null) return { ok: false, reason: "not_found" };
        if (
          row.state !== "awaiting_candidates" &&
          row.state !== "awaiting_restatement"
        ) {
          return { ok: false, reason: "wrong_stage" };
        }
        updateCandidates(
          db,
          captureId,
          JSON.stringify(candidates.map((text) => text.trim())),
          now(),
        );
        return { ok: true, captureId, state: "awaiting_restatement" };
      });
    },

    listRestatements() {
      try {
        return listPendingRestatementRows(db, RESTATEMENTS_PER_READ).map(
          (row) => ({
            captureId: row.captureId,
            restatement: row.restatementText,
            noConcept: row.noConcept,
            restatedAt: row.restatedAt ?? "",
            memoText: row.memoText,
            contentTitle: titleOf(row),
          }),
        );
      } catch (error) {
        throw toDbError(error);
      }
    },

    markRestatementsTaken(captureIds) {
      const at = now();
      return write(() =>
        captureIds.reduce(
          (sum, id) => sum + markRestatementTaken(db, id, at),
          0,
        ),
      );
    },

    putRecall(captureId, recalls, draftMd) {
      return write((): SenderOutcome => {
        const row = findMemoFollowupRow(db, captureId);
        if (row === null) return { ok: false, reason: "not_found" };
        if (
          row.state !== "awaiting_recall" ||
          row.restatementTakenAt === null
        ) {
          return { ok: false, reason: "wrong_stage" };
        }
        if (row.noConcept && draftMd !== null) {
          return { ok: false, reason: "draft_without_concept" };
        }
        updateRecall(db, captureId, JSON.stringify(recalls), draftMd, now());
        return { ok: true, captureId, state: "done" };
      });
    },
  };
}
