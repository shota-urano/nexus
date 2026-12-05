import type { Parent, PhrasingContent, Root, Text } from "mdast";
import type { ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

// 届いた文の表示（BD-09 6章、ADR-018、DD-01 M07）。
// 案内、教材の本文、問題、AI の応答の Markdown を、決めた書式（見出し、段落、箇条書き、
// 強調、表、リンク）だけで見せる。
// - 文の中の HTML は要素にしない（skipHtml）。生の HTML を描く部品（rehype-raw など）を
//   足さない。`dangerouslySetInnerHTML` を使わない（X-07 3章、RD-12 NFR-018）。
// - 決めた書式の外の要素（画像、コード、引用など）は作らず、中の文字だけを残す。
// - リンクは http と https だけを `a` にし、端末のブラウザで開く。ほかは文字だけにする。
// - `**大事な文**` は太字にし、下半分に黄色寄りの帯（蛍光ペン）を引く。`==重要単語==` は重要単語の色（オレンジ）で少し太く見せる
//   （本人の要望 2026-12-05。教材を作る sharpen 側と同じ書き方）。コード、リンク（URL）の中の == は変えない。

const ALLOWED_ELEMENTS = [
  // 見出し
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  // 段落（段落の中の改行を含む）
  "p",
  "br",
  // 箇条書き
  "ul",
  "ol",
  "li",
  // 強調
  "strong",
  "em",
  // 重要単語（`==語==`）
  "mark",
  // 表（remark-gfm）
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  // リンク
  "a",
];

// `==語==` を重要単語にする。1つの文字の並び（text）の中で閉じているものだけを対象にし、
// 中に = と改行を含まず、== の内側の両端が空白でないものに限る。
const KEY_TERM_PATTERN = /==(?=\S)([^=\n]+?)(?<=\S)==/g;

// 重要単語の中を探さない入れ物。リンクの文字（自動でリンクになった URL を含む）。
// コード（code、inlineCode）は text を持たないので、もともと対象にならない。
const KEY_TERM_SKIP = new Set(["link", "linkReference"]);

function splitKeyTerms(node: Text): PhrasingContent[] | null {
  const parts: PhrasingContent[] = [];
  let last = 0;
  for (const match of node.value.matchAll(KEY_TERM_PATTERN)) {
    const start = match.index;
    if (start > last) {
      parts.push({ type: "text", value: node.value.slice(last, start) });
    }
    parts.push({
      type: "emphasis",
      data: { hName: "mark" },
      children: [{ type: "text", value: match[1] }],
    });
    last = start + match[0].length;
  }
  if (parts.length === 0) return null;
  if (last < node.value.length) {
    parts.push({ type: "text", value: node.value.slice(last) });
  }
  return parts;
}

function markKeyTerms(parent: Parent) {
  const next: Parent["children"] = [];
  let changed = false;
  for (const child of parent.children) {
    if (child.type === "text") {
      const parts = splitKeyTerms(child);
      if (parts) {
        next.push(...parts);
        changed = true;
        continue;
      }
    } else if ("children" in child && !KEY_TERM_SKIP.has(child.type)) {
      markKeyTerms(child);
    }
    next.push(child);
  }
  if (changed) parent.children = next;
}

export function remarkKeyTerms() {
  return (tree: Root) => markKeyTerms(tree);
}

const SAFE_LINK_PROTOCOLS = new Set(["http:", "https:"]);

export function isSafeLink(href: string | undefined): href is string {
  if (!href) return false;
  try {
    return SAFE_LINK_PROTOCOLS.has(new URL(href).protocol);
  } catch {
    // 絶対の URL として読めないもの（相対の道など）はリンクにしない。
    return false;
  }
}

const DEFAULT_LINK_CLASS = "underline underline-offset-2";

function Link({
  href,
  children,
  className = DEFAULT_LINK_CLASS,
}: {
  href?: string;
  children?: ReactNode;
  className?: string;
}) {
  if (!isSafeLink(href)) return <span>{children}</span>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
    >
      {children}
    </a>
  );
}

const COMPONENTS: Components = {
  h1: ({ children }) => <h1 className="mt-4 text-xl font-bold">{children}</h1>,
  h2: ({ children }) => <h2 className="mt-4 text-lg font-bold">{children}</h2>,
  h3: ({ children }) => (
    <h3 className="mt-3 text-base font-bold">{children}</h3>
  ),
  p: ({ children }) => <p className="my-2 leading-relaxed">{children}</p>,
  // 大事な文は太字にし、下の約 40% に黄色寄りの帯を引く（蛍光ペン）。行をまたいでも帯を切らない。
  strong: ({ children }) => (
    <strong className="box-decoration-clone bg-[linear-gradient(transparent_60%,var(--color-strong-band)_60%)] font-bold">
      {children}
    </strong>
  ),
  // 太字の中の重要単語は、帯の上でも読めるよう明るいオレンジにする。
  mark: ({ children }) => (
    <mark className="bg-transparent font-semibold text-key-term in-[strong]:text-key-term-in-band">
      {children}
    </mark>
  ),
  ul: ({ children }) => <ul className="my-2 list-disc pl-6">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 list-decimal pl-6">{children}</ol>,
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto">
      <table className="border-collapse text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border px-2 py-1 text-left font-semibold">{children}</th>
  ),
  td: ({ children }) => <td className="border px-2 py-1">{children}</td>,
  a: ({ href, children }) => <Link href={href}>{children}</Link>,
};

// linkClassName: リンクの見た目を置き換えるときに渡す。押す場所を 44 ピクセル四方以上に
// したい面（BD-09 5章）で使う。渡さなければ下線だけのリンクにする。
export function ReceivedText({
  markdown,
  linkClassName,
}: {
  markdown: string;
  linkClassName?: string;
}) {
  const components: Components = linkClassName
    ? {
        ...COMPONENTS,
        a: ({ href, children }) => (
          <Link href={href} className={linkClassName}>
            {children}
          </Link>
        ),
      }
    : COMPONENTS;
  return (
    <div className="break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkKeyTerms]}
        skipHtml
        allowedElements={ALLOWED_ELEMENTS}
        unwrapDisallowed
        components={components}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
