import type { Database } from "../../db/connection";
import { findNoticeRow, NOTICE_KIND } from "../../repositories/notice";

// AI チャットに渡す内容の組み立てのうち、知らせに固有の処理（DD-01 M39。DD-02 3章 P07 手順 3。
// CR-033。案の Q-F3 の答え: 知らせも AI に質問の対象にする）。送り元、重さ、見出し、本文を読む材料の文にする。
// 対象の種類は `page` だけで、知らせの全体を入れる。

const SEVERITY_LABELS: Record<string, string> = {
  critical: "緊急（critical）",
  high: "高（high）",
  medium: "中（medium）",
  low: "小（low）",
};

const SENDER_LABELS: Record<string, string> = {
  "vuln-watch": "vuln-watch（脆弱性の見張り）",
  "brain-capture": "brain-harness の書き残しの取り込み",
  // CR-037。
  sharpen: "sharpen の学習セットの配信",
  se: "software-engineer ハーネスの /se の質問",
  // CR-049。
  "kura-capture": "蔵の書き残しの取り込み",
};

export const noticeChat = {
  kind: NOTICE_KIND,
  buildAnswerMaterial(db: Database, contentId: number): string | null {
    const row = findNoticeRow(db, contentId);
    if (row === null) return null;
    return [
      `# 知らせ: ${row.title}`,
      `送り元: ${SENDER_LABELS[row.sender] ?? row.sender}`,
      `重さ: ${row.level === "alert" ? "要対応（alert）" : "読むだけ（read）"}`,
      ...(row.severity === null
        ? []
        : [`危険度: ${SEVERITY_LABELS[row.severity] ?? row.severity}`]),
      `届いた日時: ${row.receivedAt}`,
      "本文:",
      row.bodyMd === "" ? "（無い）" : row.bodyMd,
    ].join("\n");
  },
};
