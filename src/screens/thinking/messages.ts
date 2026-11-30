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

export function failedText(operation: "確定" | "送り直す"): string {
  return THINKING_MESSAGES["MSG-003"].replace("{操作}", () => operation);
}

export function aiFailedText(step: "反論" | "評価"): string {
  return THINKING_MESSAGES["MSG-074"].replace("{段}", () => step);
}

// 種目（BD-07 4.2）。
export const THINKING_KIND_LABELS = {
  question: "問い",
  judgment: "判断",
  taste: "Taste",
  refutation: "反証",
  connection: "接続",
} as const;

// 進み具合（BD-07 4.2。Q-151 の答え）。
export const THINKING_STATUS_LABELS = {
  not_started: "未着手",
  awaiting_adversary: "反論待ち",
  awaiting_v2: "v2 待ち",
  awaiting_evaluation: "評価待ち",
  awaiting_weakness: "弱点の確定待ち",
  done: "完了",
} as const;

// 確信度の選択肢（0〜100% の10刻み。Q-147 の答え）。
export const CONFIDENCE_CHOICES = Array.from({ length: 11 }, (_, i) => i * 10);
