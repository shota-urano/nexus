import { DesignEntryScreen } from "../../../../../screens/designs/design-entry-screen";
import { DESIGN_MESSAGES } from "../../../../../screens/designs/messages";
import { EmptyState } from "../../../../../ui/empty-state";
import { TopBar } from "../../../_frame/top-bar";

// SCR-022 デザインの詳細の道 `/designs/entries/{entryId}`（DD-01 M01。BD-03 2章 遷移表、CR-044）。
// 中身は M48 に任せる。番号として読めなければ MSG-019 を出す（BD-03 2章 URL の直接入力）。

const ID_PATTERN = /^[1-9][0-9]*$/;

export default async function DesignEntryRoute({
  params,
}: {
  params: Promise<{ entryId: string }>;
}) {
  const { entryId } = await params;
  const id = ID_PATTERN.test(entryId) ? Number(entryId) : NaN;
  return (
    <main>
      <TopBar title="Designs" back={{ href: "/designs", label: "一覧へ" }} />
      {Number.isSafeInteger(id) ? (
        <DesignEntryScreen entryId={id} />
      ) : (
        <EmptyState message={DESIGN_MESSAGES["MSG-019"]} />
      )}
    </main>
  );
}
