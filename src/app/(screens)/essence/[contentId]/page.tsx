import { ESSENCE_MESSAGES } from "../../../../screens/essence/messages";
import { EmptyState } from "../../../../ui/empty-state";
import { TopBar } from "../../_frame/top-bar";
import { EssenceStudyRoute as StudyRoute } from "./study-route";

// SCR-013 本質の学習の道 `/essence/{contentId}`（DD-01 M01。CR-026）。中身は M35 に任せる。
// 内容ID として読めなければ、教材が無いときと同じく MSG-019 を出す（BD-03 2章 URL の直接入力）。

const ID_PATTERN = /^[1-9][0-9]*$/;

export default async function EssenceStudyPage({
  params,
}: {
  params: Promise<{ contentId: string }>;
}) {
  const { contentId } = await params;
  const id = ID_PATTERN.test(contentId) ? Number(contentId) : NaN;
  return (
    <main>
      {Number.isSafeInteger(id) ? (
        <StudyRoute contentId={id} />
      ) : (
        <>
          <TopBar
            title="Essence"
            back={{ href: "/essence", label: "一覧へ" }}
          />
          <EmptyState message={ESSENCE_MESSAGES["MSG-019"]} />
        </>
      )}
    </main>
  );
}
