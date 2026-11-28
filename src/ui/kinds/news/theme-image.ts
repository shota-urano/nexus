// 記事のテーマと、記事の代わりの絵の対応（DD-01 M08。BD-03 SCR-001 3.2 の記事の代わりの絵。CR-025）。
// 記事に画像の URL が無いとき、または画像の読み込みに失敗したときに、テーマごとの絵を出す。
// - 絵は Codex（gpt-image）が作った8枚（`public/img/news/`。プロンプトも同じ場所）。
// - テーマは brain-harness が送る自由な文字列（IF-001）。「問い:」で始まるテーマは全て問いの絵にする。
// - 対応に無いテーマは既定の絵にする。
// - 絵を替えるときは、名前の版の番号を上げる（DD-09 2.1。CR-017 で長く貯めて返すため）。

const IMAGE_DIR = "/img/news";

/** テーマに当たらないときの既定の絵 */
export const DEFAULT_NEWS_IMAGE = `${IMAGE_DIR}/news_default_001.png`;

/** 問い（「問い:」で始まるテーマ）の絵 */
export const QUESTION_NEWS_IMAGE = `${IMAGE_DIR}/news_question_001.png`;

/** テーマの名前と絵の対応（brain-harness の `reference/関心.md` の「毎日追う」テーマとブックマーク） */
export const THEME_NEWS_IMAGES: Readonly<Record<string, string>> = {
  "AI の最新情報": `${IMAGE_DIR}/news_ai_latest_001.png`,
  "AI の未来": `${IMAGE_DIR}/news_ai_future_001.png`,
  "AI の上手い使い方": `${IMAGE_DIR}/news_ai_howto_001.png`,
  お金: `${IMAGE_DIR}/news_money_001.png`,
  ハーネスの考え方: `${IMAGE_DIR}/news_harness_001.png`,
  ブックマーク: `${IMAGE_DIR}/news_bookmark_001.png`,
};

// 問いのテーマの頭。全角のコロンも同じに扱う。
const QUESTION_PREFIXES = ["問い:", "問い："];

/** 記事のテーマに合う代わりの絵の道 */
export function fallbackImageFor(theme: string): string {
  const name = theme.trim();
  if (QUESTION_PREFIXES.some((prefix) => name.startsWith(prefix))) {
    return QUESTION_NEWS_IMAGE;
  }
  return THEME_NEWS_IMAGES[name] ?? DEFAULT_NEWS_IMAGE;
}
