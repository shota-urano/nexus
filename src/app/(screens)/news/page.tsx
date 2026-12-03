import { ArticleRoute } from "./article-route";
import { NewsGalaxyRoute } from "./galaxy-route";

// SCR-002 News Galaxy の道 `/news`（DD-01 M01）。中身は M03 に任せる。
// SCR-003 記事の詳細（CR-041 で「記事の案内」から呼び名を替えた）は道を持たない（DD-01 M01）ので、SCR-001、SCR-007〜SCR-009 から全画面で開くときは
// 同じ道に `article={contentId}` を付けて開く（M05 の一覧の行の行き先）。
// 記事の詳細の「AI に質問」（SCR-003-A05）は案内の操作の並びに置く（BD-03 SCR-003 の 3.2）。
// 上の帯（「読んだ」とブックマークを含む。CR-041）は `article-route.tsx` に任せる。
// 「AI に質問」を押すと、その記事を対象に AI チャットの面（SCR-006）を開く（BD-03 4章）。

const ID_PATTERN = /^[1-9][0-9]*$/;

// `article` の値を内容ID にする。内容ID の形でなければ null。
function articleIdOf(value: string): number | null {
  if (!ID_PATTERN.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export default async function NewsRoute({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { article } = await searchParams;
  if (typeof article === "string") {
    return (
      <main>
        <ArticleRoute contentId={articleIdOf(article)} />
      </main>
    );
  }
  return <NewsGalaxyRoute />;
}
