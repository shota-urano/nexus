import { BooksRoute } from "./books-route";

// SCR-019 Books の道 `/books` と `/books?list={contentId}`（DD-01 M01。BD-03 2章 遷移表、CR-036）。
// ホームの円形 HUD と English・Essence の一覧には置かず、ホームの Books の行と Explore の行から開く
// （Q-138 の答え）。`list` が内容ID として読めなければ、いちばん新しい月を出す。

const ID_PATTERN = /^[1-9][0-9]*$/;

export default async function BooksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { list } = await searchParams;
  const id =
    typeof list === "string" && ID_PATTERN.test(list) ? Number(list) : null;
  return (
    <main>
      <BooksRoute
        initialListId={id !== null && Number.isSafeInteger(id) ? id : null}
      />
    </main>
  );
}
