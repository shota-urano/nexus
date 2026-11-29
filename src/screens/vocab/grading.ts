import type { VocabGrade } from "../../contracts/vocab";

// 復習の判定（DD-01 M42。BD-03 SCR-018-A05。CR-034）。sharpen の単語帳と同じ決まり:
// 前後の空白と大文字小文字と、続く空白と末尾の句点をそろえて一致なら ○、編集距離が2以下なら △、ほかは ×。
// 本人がその場で ○・△・× を直せる。

export function normalize(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[.。]$/, "");
}

export function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [
    i,
    ...Array<number>(b.length).fill(0),
  ]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return d[a.length][b.length];
}

export function gradeAnswer(given: string, word: string): VocabGrade {
  const a = normalize(given);
  const e = normalize(word);
  if (a === e) return "o";
  return a !== "" && editDistance(a, e) <= 2 ? "d" : "x";
}
