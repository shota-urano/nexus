import type { Database } from "../../db/connection";
import {
  BOOKS_KIND,
  findBooksList,
  listBookCandidates,
} from "../../repositories/books";

// AI チャットに渡す内容の組み立てのうち、Books に固有の処理（DD-01 M43。DD-02 3章 P07 手順 3。
// CR-036。Q-136 の答え: AI に質問の対象にする）。対象の種類は `page` だけで、その月の一覧の全体を入れる。

const LANE_LABELS: Record<string, string> = {
  liberal: "Essence",
  en: "English",
};

const KIND_LABELS: Record<string, string> = {
  book: "本",
  doc: "公式の文書",
  paper: "論文",
  course: "講座",
};

const SELECTION_LABELS: Record<string, string> = {
  undecided: "未定",
  read: "読む",
  skip: "要らない",
};

export const booksChat = {
  kind: BOOKS_KIND,
  buildAnswerMaterial(db: Database, contentId: number): string | null {
    const list = findBooksList(db, contentId);
    if (list === null) return null;
    const lines = [
      `# ${list.title}（sharpen が選んだ教材の候補の一覧）`,
      `月: ${list.month}`,
    ];
    let group = "";
    for (const c of listBookCandidates(db, contentId)) {
      const key = `${c.lane}\n${c.theme}`;
      if (key !== group) {
        group = key;
        lines.push("", `## ${LANE_LABELS[c.lane] ?? c.lane}: ${c.theme}`);
      }
      const meta = [
        KIND_LABELS[c.kind] ?? c.kind,
        c.author === "" ? null : `著者 ${c.author}`,
        c.year === null ? null : `${c.year}年`,
        c.score === null ? null : `点数 ${c.score}`,
        `本人の選択 ${SELECTION_LABELS[c.selection] ?? c.selection}`,
      ].filter((part): part is string => part !== null);
      lines.push(
        "",
        `### ${c.title}`,
        meta.join("、"),
        ...(c.url === null ? [] : [`リンク: ${c.url}`]),
        "理由:",
        c.reasonMd,
      );
    }
    return lines.join("\n");
  },
};
