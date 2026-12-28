// 蔵のアイコンで出す MSG（BD-09 1.1、2章。CR-050）。文言は BD-09 を正とし、ここに写す。
// M23 の文言と同じであることはテストで確かめる。

export const KURA_MESSAGES = {
  "MSG-084": "蔵に入れられませんでした。もう一度押してください。",
  "MSG-085": "取り消せませんでした。もう一度押してください。",
  "MSG-086":
    "一言を送れませんでした。書いた文は欄に残っています。もう一度送ってください。",
} as const;

export type KuraMessageId = keyof typeof KURA_MESSAGES;
