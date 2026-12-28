import { pickSharedUrl } from "../../../contracts/designs";
import { DesignsScreen } from "../../../screens/designs/designs-screen";
import { TopBar } from "../_frame/top-bar";

// SCR-021 Designs の道 `/designs`（DD-01 M01。BD-03 2章 遷移表、CR-043）。中身は M48 に任せる。
// Library の上の行から開く（Q-158 の AI の案）。Android の共有（manifest の `share_target`）と
// ブックマークレットは、道に `url`、`text`、`title` を付けてここを開く。その値から URL の欄に入れる値を選ぶ
// （DD-02 FN-066 手順 5）。チャットの入口は置かない（Q-160 の AI の案）。
// 道の `taste` があれば、「テイスト別」をそのテイストで絞って開く（SCR-022 から戻るとき。CR-044）。
// 道の `tab` が `parts` なら「パーツ図鑑」（CR-045）、`prompts` なら「頼み方」を開く。

type SearchParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string | null =>
  (Array.isArray(value) ? value[0] : value) ?? null;

export default async function DesignsRoute({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const sharedUrl = pickSharedUrl({
    url: first(params.url),
    text: first(params.text),
    title: first(params.title),
  });
  const tab = first(params.tab);
  return (
    <main>
      <TopBar title="Designs" />
      <DesignsScreen
        sharedUrl={sharedUrl}
        initialTaste={first(params.taste)}
        initialTab={
          sharedUrl === null && (tab === "parts" || tab === "prompts")
            ? tab
            : undefined
        }
      />
    </main>
  );
}
