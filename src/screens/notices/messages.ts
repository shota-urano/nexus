// 知らせの画面（SCR-017）で出す MSG（BD-09 1.1、2章）。文言は BD-09 を正とし、ここに写す。
// 画面層はサーバの側の MSG の一覧（M23）を読み込まない（DD-01 1.1）ので、文言をここに持つ。

export const NOTICE_MESSAGES = {
  "MSG-003": "{操作}できませんでした。もう一度押してください。",
  "MSG-019": "内容を読み込めませんでした。もう一度開いてください。",
  "MSG-060": "知らせはまだありません。",
} as const;

export type StateOperation = "保存" | "保存を外す" | "既読に" | "未読に戻す";

export function stateFailedMessage(operation: StateOperation): string {
  return NOTICE_MESSAGES["MSG-003"].replace("{操作}", () => operation);
}

// 送り元と重さの表示の名前（BD-03 SCR-017-O02、O03）。
export const NOTICE_SENDER_LABELS = {
  "vuln-watch": "脆弱性の見張り",
  "brain-capture": "書き残しの取り込み",
  // CR-037。識別子と同じ英語の字にする（2026-11-30 本人の答え）。
  sharpen: "sharpen",
  se: "se",
  // CR-049。
  "kura-capture": "蔵の取り込み",
} as const;

// 危険度の表示の名前（BD-03 SCR-017-O09。本人の要望 2026-11-29）。
export const NOTICE_SEVERITY_LABELS = {
  critical: "緊急",
  high: "高",
  medium: "中",
  low: "小",
} as const;

export const NOTICE_LEVEL_LABELS = {
  alert: "要対応",
  read: "読むだけ",
} as const;
