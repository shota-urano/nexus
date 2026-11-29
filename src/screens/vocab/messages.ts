// 単語帳の画面（SCR-018）で出す MSG（BD-09 1.1）。文言は BD-09 を正とし、ここに写す。

export const VOCAB_MESSAGES = {
  "MSG-003": "{操作}できませんでした。もう一度押してください。",
  "MSG-019": "内容を読み込めませんでした。もう一度開いてください。",
  "MSG-062": "「{語}」はもう単語帳にあります。",
  "MSG-063":
    "この語は、今は記録できません（ほかの端末で答え済みか、二重に送りました）。画面を開き直してください。",
  "MSG-064": "未学習の語はありません。",
  "MSG-065": "今日の復習は終わりました。",
  "MSG-066": "「{語}」を単語帳から消します。答えの記録も消えます。消しますか。",
} as const;

export function fill(
  text: string,
  values: Readonly<Record<string, string>>,
): string {
  return text.replace(/\{([^{}]+)\}/g, (_, name: string) => values[name] ?? "");
}
