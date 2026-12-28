// Designs の画面（SCR-021。CR-043、CR-045）とデザインの詳細（SCR-022。CR-044）で出す MSG（BD-09 1.1、2章）。文言は BD-09 を正とし、ここに写す。
// 画面層はサーバの側の MSG の一覧（M23）を読み込まない（DD-01 1.1）ので、文言をここに持つ。
// M23 の文言と同じであることはテストで確かめる。

export const DESIGN_MESSAGES = {
  "MSG-003": "{操作}できませんでした。もう一度押してください。",
  "MSG-019": "内容を読み込めませんでした。もう一度開いてください。",
  "MSG-078":
    "デザインのリンクはまだありません。上の欄に URL を入れて残してください。",
  "MSG-079": "URL は http:// か https:// で始まる形で入れてください。",
  "MSG-080": "前に残したリンクです。",
  "MSG-081":
    "解析したデザインはまだありません。vogue が解析すると、ここにテイスト別に並びます。",
  "MSG-083":
    "パーツ図鑑はまだありません。vogue がパーツの実例を送ると、ここにパーツごとに並びます。",
} as const;

export function designFailedMessage(
  operation: "残す" | "消す" | "コピー",
): string {
  return DESIGN_MESSAGES["MSG-003"].replace("{操作}", () => operation);
}
