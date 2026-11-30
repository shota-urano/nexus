// ニュースの見出しの先頭のタグ（CR-039）。
// 送り元（brain-collect）は見出しの先頭に「[金融] 」「[問い:…] 」のようなタグを付けて送る。
// テーマは別の欄で出すので、見出しからは外す。外すと空になるときは外さない。

const LEADING_TAG = /^\s*\[[^\]\n\r]{1,60}\]\s*/;

export function stripNewsTitleTag(title: string): string {
  const stripped = title.replace(LEADING_TAG, "");
  return stripped === "" ? title : stripped;
}
