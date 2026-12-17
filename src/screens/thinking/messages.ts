// Thinking の画面（SCR-020。CR-038）で出す MSG（BD-09 1.1、2章）と言葉。文言は BD-09 を正とし、ここに写す。
// 画面層はサーバの側の MSG の一覧（M23）を読み込まない（DD-01 1.1）ので、文言をここに持つ。

export const THINKING_MESSAGES = {
  "MSG-003": "{操作}できませんでした。もう一度押してください。",
  "MSG-019": "内容を読み込めませんでした。もう一度開いてください。",
  "MSG-072": "思考トレのお題はまだありません。",
  "MSG-073": "確定すると直せません。確定しますか。",
  "MSG-074": "{段}を作れませんでした。「送り直す」を押してください。",
  "MSG-076":
    "この段は、今は確定できません（ほかの端末で確定したか、前の段が終わっていません）。画面を開き直してください。",
} as const;

export function failedText(
  operation: "確定" | "送り直す" | "送信" | "操作",
): string {
  return THINKING_MESSAGES["MSG-003"].replace("{操作}", () => operation);
}

export function aiFailedText(
  step: "反論" | "評価" | "AI の発言" | "弱点1行の案" | "今日のまとめ",
): string {
  return THINKING_MESSAGES["MSG-074"].replace("{段}", () => step);
}

// 種目（BD-07 4.2）。
export const THINKING_KIND_LABELS = {
  question: "問い",
  judgment: "判断",
  taste: "Taste",
  refutation: "反証",
  connection: "接続",
  // CR-046（教養×Thinking 統合設計 2 節）
  purpose: "目的",
  linkage: "つながり",
  mechanism: "仕組み",
} as const;

// 進み具合（BD-07 4.2。Q-151 の答え）。
export const THINKING_STATUS_LABELS = {
  not_started: "未着手",
  sparring: "壁打ち中",
  awaiting_adversary: "反論待ち",
  awaiting_v2: "直した答え待ち",
  awaiting_evaluation: "評価待ち",
  awaiting_weakness: "弱点の確定待ち",
  done: "完了",
} as const;

// 確信度の選択肢（0〜100% の10刻み。Q-147 の答え）。
export const CONFIDENCE_CHOICES = Array.from({ length: 11 }, (_, i) => i * 10);

// 壁打ちの回の言葉（CR-046。統合設計 3「時間の扱い」）。
export const SPARRING_TEXTS = {
  nudge: "そろそろ答えを直す時間",
  over20:
    "20分たちました。打ち切りはしません。区切りのよい所で直した答えを書いてください。",
  summaryWriting: "AI が今日のまとめを書いています",
  stopped30:
    "30分を過ぎたので、壁打ちはここまでです。直した答えを書いてください。",
  paused: "中断しています",
  idle: "10分入力が無かったので、最後の入力の時刻で止まっています",
} as const;

// 秒を「m:ss」にする。
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
