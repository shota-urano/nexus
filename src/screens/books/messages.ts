// Books の画面（SCR-019。CR-036）で出す MSG（BD-09 1.1、2章）。文言は BD-09 を正とし、ここに写す。
// 画面層はサーバの側の MSG の一覧（M23）を読み込まない（DD-01 1.1）ので、文言をここに持つ。
// M23 の文言と同じであることはテストで確かめる。

export const BOOKS_MESSAGES = {
  "MSG-003": "{操作}できませんでした。もう一度押してください。",
  "MSG-019": "内容を読み込めませんでした。もう一度開いてください。",
  "MSG-069": "Books の教材の候補はまだ届いていません。",
} as const;

export const RECORD_FAILED = BOOKS_MESSAGES["MSG-003"].replace(
  "{操作}",
  "記録",
);

// 画面に出す言葉（BD-03 SCR-019。選択は Q-140 の答えの言葉）。
export const SELECTION_LABELS = {
  read: "読む",
  skip: "要らない",
  undecided: "未定",
} as const;

export const KIND_LABELS = {
  book: "本",
  doc: "公式の文書",
  paper: "論文",
  course: "講座",
} as const;

export const LANE_LABELS = {
  liberal: "Essence",
  en: "English",
} as const;

// 月の表示。今年なら「12月」、今年でなければ「2025年12月」（BD-03 SCR-019-I01）。
export function monthLabel(month: string, thisYear: number): string {
  const [year, mon] = month.split("-");
  return Number(year) === thisYear
    ? `${Number(mon)}月`
    : `${year}年${Number(mon)}月`;
}
