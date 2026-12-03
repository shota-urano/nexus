import type { Database } from "../../db/connection";
import { toDbError } from "../../db/errors";
import { inReadTransaction, inWriteTransaction } from "../../db/transaction";
import {
  type ContentStateRow,
  findContentState,
  setContentRead,
} from "../../repositories/content-state";
import {
  type EssenceAnswerRow,
  type EssenceSetListRow,
  findEssenceImage,
  findEssenceProblemsJson,
  findEssenceSetDetail,
  listEssenceSetRows,
  upsertEssenceAnswerRow,
} from "../../repositories/essence";
import type { Clock } from "../../shared/clock";
import { formatDateTime } from "../../shared/datetime";
import { NexusError } from "../../shared/errors";
import { type Page, type PageQuery, toPage } from "../../shared/paging";

// 本質の一覧、教材、完了、4コマの画像（DD-01 M36。DD-02 FN-031〜FN-033、3章 P03、P04、DD-05。CR-026）。
// 端末の API の入口（M11）に渡す。入口層は DB を読み込まないので、DB の接続をここに閉じ込める。

// `openapi.yaml` の `EssenceAnswerItem`。
export interface EssenceAnswerItem {
  no: number;
  answer: string;
}

// `openapi.yaml` の `EssenceGrade`。
export interface EssenceGrade {
  no: number;
  grade: "o" | "d" | "x";
  feedbackMd: string;
}

// `openapi.yaml` の `EssenceAnswer`。
export interface EssenceAnswer {
  contentId: number;
  answers: EssenceAnswerItem[];
  completedAt: string;
}

// `openapi.yaml` の `EssenceGrading`。
export interface EssenceGrading {
  grades: EssenceGrade[];
  gradedAt: string;
}

export interface EssenceContentState {
  contentId: number;
  isNew: boolean;
  isRead: boolean;
  isSaved: boolean;
  savedAt: string | null;
}

// `openapi.yaml` の `EssenceSetSummary`。
export interface EssenceSetSummary {
  contentId: number;
  unitTitle: string;
  targetDate: string;
  receivedAt: string;
  isNew: boolean;
  isRead: boolean;
  isSaved: boolean;
  isCompleted: boolean;
  isGraded: boolean;
}

// `openapi.yaml` の `EssenceProblem`。完了の前は `answerMd` を null にする（DD-02 FN-032）。
// `phase` は教材の中で先に答える問題（`before`）か、問題の段で答える問題（`after`）か（CR-042）。
export interface EssenceProblem {
  no: number;
  phase: "before" | "after";
  questionMd: string;
  answerMd: string | null;
}

// `openapi.yaml` の `EssenceSetDetail`。
export interface EssenceSetDetail {
  contentId: number;
  unitTitle: string;
  targetDate: string;
  lessonMd: string;
  problems: EssenceProblem[];
  closingMd: string | null;
  hasImage: boolean;
  state: EssenceContentState;
  lastAnswer: EssenceAnswer | null;
  grading: EssenceGrading | null;
}

export interface EssenceLearning {
  // 一覧（FN-031）。対象日の新しい順に 3章 P03 で返す。
  listSets(query: PageQuery): Page<EssenceSetSummary>;
  // 教材（FN-032）。内容が無いか本質でなければ NOT_FOUND を投げる。
  getSet(contentId: number): EssenceSetDetail;
  // 完了（FN-033）。答えを置き換え、既読にする。返った採点は残す。内容が無いか本質でなければ
  // NOT_FOUND を、問題番号が問題と重なりなく全て一致しなければ INPUT_INVALID（MSG-019）を投げる。
  putAnswer(contentId: number, answers: EssenceAnswerItem[]): EssenceAnswer;
  // 4コマの画像（FN-032）。無ければ NOT_FOUND を投げる。
  getImage(contentId: number): { mediaType: string; data: Uint8Array };
}

function toState(row: ContentStateRow): EssenceContentState {
  return {
    contentId: row.contentId,
    isNew: row.openedAt === null,
    isRead: row.isRead,
    isSaved: row.isSaved,
    savedAt: row.savedAt,
  };
}

function toSummary(row: EssenceSetListRow): EssenceSetSummary {
  return {
    contentId: row.contentId,
    unitTitle: row.unitTitle,
    targetDate: row.targetDate,
    receivedAt: row.receivedAt,
    isNew: row.openedAt === null,
    isRead: row.isRead,
    isSaved: row.isSaved,
    isCompleted: row.isCompleted,
    isGraded: row.isGraded,
  };
}

function notFound(): NexusError {
  return new NexusError("NOT_FOUND", "本質の教材が無い");
}

export function toGrading(
  answer: EssenceAnswerRow | null,
): EssenceGrading | null {
  if (
    answer === null ||
    answer.gradingJson === null ||
    answer.gradedAt === null
  ) {
    return null;
  }
  return {
    grades: JSON.parse(answer.gradingJson) as EssenceGrade[],
    gradedAt: answer.gradedAt,
  };
}

// 答えの問題番号が、問題の番号と重なりなく全て一致するか（DD-02 FN-033 手順 2）。
export function answersMatchProblems(
  answers: { no: number }[],
  numbers: number[],
): boolean {
  const given = new Set(answers.map((answer) => answer.no));
  if (given.size !== answers.length) return false;
  const expected = new Set(numbers);
  if (given.size !== expected.size) return false;
  for (const no of given) {
    if (!expected.has(no)) return false;
  }
  return true;
}

export function createEssenceLearning(deps: {
  db: Database;
  clock: Clock;
}): EssenceLearning {
  const { db, clock } = deps;

  return {
    listSets({ after, limit }) {
      try {
        const rows = listEssenceSetRows(db, after, limit + 1);
        return toPage(
          rows,
          limit,
          (row) => ({ value: row.targetDate, id: row.contentId }),
          toSummary,
        );
      } catch (error) {
        throw toDbError(error);
      }
    },

    getSet(contentId) {
      const { detail, state } = inReadTransaction(db, () => {
        const found = findEssenceSetDetail(db, contentId);
        return {
          detail: found,
          state: found === null ? null : findContentState(db, contentId),
        };
      });
      if (detail === null || state === null) throw notFound();
      const completed = detail.answer !== null;
      const problems = (
        JSON.parse(detail.problemsJson) as {
          no: number;
          phase?: "before";
          questionMd: string;
          answerMd: string;
        }[]
      ).map((problem): EssenceProblem => ({
        no: problem.no,
        // 残した問題に印が無ければ問題の段で答える問題（CR-042 より前のセットも同じ）。
        phase: problem.phase === "before" ? "before" : "after",
        questionMd: problem.questionMd,
        // 完了の前は答えと採点の観点を返さない（考える前に答えを見せない。DD-02 FN-032）。
        answerMd: completed ? problem.answerMd : null,
      }));
      return {
        contentId: detail.contentId,
        unitTitle: detail.unitTitle,
        targetDate: detail.targetDate,
        lessonMd: detail.lessonBodyMd,
        problems,
        closingMd: detail.closingMd,
        hasImage: detail.hasImage,
        state: toState(state),
        lastAnswer:
          detail.answer === null
            ? null
            : {
                contentId: detail.contentId,
                answers: JSON.parse(
                  detail.answer.answersJson,
                ) as EssenceAnswerItem[],
                completedAt: detail.answer.completedAt,
              },
        grading: toGrading(detail.answer),
      };
    },

    putAnswer(contentId, answers) {
      const completedAt = formatDateTime(clock.now());
      inWriteTransaction(db, () => {
        const problemsJson = findEssenceProblemsJson(db, contentId);
        if (problemsJson === null) throw notFound();
        const numbers = (JSON.parse(problemsJson) as { no: number }[]).map(
          (problem) => problem.no,
        );
        if (!answersMatchProblems(answers, numbers)) {
          throw new NexusError(
            "INPUT_INVALID",
            "セットに無い問題番号があるか、問題が足りない",
            { msg: "MSG-019" },
          );
        }
        upsertEssenceAnswerRow(
          db,
          contentId,
          JSON.stringify(answers),
          completedAt,
        );
        // 3章 P04 で既読にする（RD-03 R12）。もう既読なら変えない。
        setContentRead(db, contentId, true, completedAt);
      });
      return { contentId, answers, completedAt };
    },

    getImage(contentId) {
      let image: { mediaType: string; data: Uint8Array } | null;
      try {
        image = findEssenceImage(db, contentId);
      } catch (error) {
        throw toDbError(error);
      }
      if (image === null) throw notFound();
      return image;
    },
  };
}
