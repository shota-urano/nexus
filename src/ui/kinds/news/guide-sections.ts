// 記事の案内（Markdown）を、見出しごとのブロックに分ける（DD-01 M08。CR-039）。
// 送り元（brain-collect）の案内は「**何があった**」のような太字だけの行を見出しにし、その下の行に
// 中身を書き、最後に「[記事を開く](URL) ｜ 出どころの名前」の行を置く。
// - 太字だけの行と Markdown の見出しの行（`#`〜`######`）を見出しにし、次の見出しまでを中身にする。
//   最初の見出しより前の文は、見出しの無いブロックにする。
// - 中身の1行ずつを段落にする（改行が1行の中に詰まって見えないように）。箇条書きと表の行は続けたままにする。
// - 最後の「[…](URL) ｜ 名前」の行は、URL が元の記事と同じなら外し、名前を出どころとして返す
//   （元の記事を開く操作はアイコンで別に置くので、同じリンクを2つ出さない）。

export interface GuideSection {
  heading: string | null;
  bodyMd: string;
}

export interface SplitGuide {
  sections: GuideSection[];
  /** 出どころの名前（「日本銀行 新着情報」など）。無ければ null */
  sourceName: string | null;
}

const BOLD_HEADING = /^\s*(?:\*\*|__)(.+?)(?:\*\*|__)\s*[:：]?\s*$/;
const MD_HEADING = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/;
const SOURCE_LINE = /^\s*\[([^\]]+)\]\((\S+?)\)\s*(?:[｜|]\s*(.*?))?\s*$/;
// 段落を分けずに続ける行（箇条書き、番号付きの並び、表、字下げの続き）。
const BLOCK_LINE = /^\s*(?:[-*+]\s|\d+[.)]\s|\|)|^\s{2,}\S/;

function headingOf(line: string): string | null {
  const bold = BOLD_HEADING.exec(line);
  if (bold) return bold[1].trim();
  const md = MD_HEADING.exec(line);
  return md ? md[1].trim() : null;
}

// 中身の行を段落に分ける。箇条書きと表の行が続くところは、そのまま続ける。
function toParagraphs(lines: readonly string[]): string {
  const out: string[] = [];
  let previousIsBlock = false;
  for (const line of lines) {
    if (line.trim() === "") {
      out.push("");
      previousIsBlock = false;
      continue;
    }
    const isBlock = BLOCK_LINE.test(line);
    const last = out.at(-1);
    if (last !== undefined && last !== "" && !(isBlock && previousIsBlock)) {
      out.push("");
    }
    out.push(line);
    previousIsBlock = isBlock;
  }
  return out.join("\n").trim();
}

export function splitGuide(markdown: string, sourceUrl: string): SplitGuide {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  let sourceName: string | null = null;
  // 最後の空でない行が元の記事へのリンクなら外す。
  let lastIndex = lines.length - 1;
  while (lastIndex >= 0 && lines[lastIndex].trim() === "") lastIndex -= 1;
  if (lastIndex >= 0) {
    const source = SOURCE_LINE.exec(lines[lastIndex]);
    if (source && source[2] === sourceUrl) {
      sourceName = source[3]?.trim() || null;
      lines.length = lastIndex;
    }
  }
  const sections: GuideSection[] = [];
  let heading: string | null = null;
  let body: string[] = [];
  const flush = () => {
    const bodyMd = toParagraphs(body);
    if (heading !== null || bodyMd !== "") sections.push({ heading, bodyMd });
  };
  for (const line of lines) {
    const next = headingOf(line);
    if (next !== null) {
      flush();
      heading = next;
      body = [];
    } else {
      body.push(line);
    }
  }
  flush();
  return { sections, sourceName };
}
