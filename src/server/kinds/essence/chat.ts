import type { Database } from "../../db/connection";
import { findChatEssenceSet } from "../../repositories/essence";
import { ESSENCE_KIND } from "./ingest";

// AI チャットに渡す内容の組み立てのうち、本質に固有の処理（DD-01 M36。DD-02 3章 P07 手順 3、
// BD-02 FN-015 業務ルール。CR-026）。単元の名前とレッスンの本文と問題文を、読む材料の文にする。
// 問題の答えと採点の観点（`answerMd`）は渡さない（考える前に答えを見せないため。sharpen `教養レーン.md`）。

export function buildEssenceAnswerMaterial(
  db: Database,
  contentId: number,
): string | null {
  const set = findChatEssenceSet(db, contentId);
  if (set === null) return null;
  const problems = JSON.parse(set.problemsJson) as {
    no: number;
    questionMd: string;
  }[];
  const lines = [
    "種類: Essence（本質）の教材",
    `単元の名前: ${set.unitTitle}`,
    "レッスンの本文:",
    set.lessonBodyMd,
  ];
  if (problems.length > 0) {
    lines.push("", "問題:");
    for (const problem of problems) {
      lines.push(`- 問題 ${problem.no}: ${problem.questionMd}`);
    }
  }
  return lines.join("\n");
}

export const essenceChat = {
  kind: ESSENCE_KIND,
  buildAnswerMaterial: (db: Database, contentId: number) =>
    buildEssenceAnswerMaterial(db, contentId),
};
