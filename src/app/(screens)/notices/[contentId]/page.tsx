import { NOTICE_MESSAGES } from "../../../../screens/notices/messages";
import { EmptyState } from "../../../../ui/empty-state";
import { TopBar } from "../../_frame/top-bar";
import { NoticeRoute as Route } from "./notice-route";

// SCR-017 知らせの中身の道 `/notices/{contentId}`（DD-01 M01。BD-03 2章 遷移表、CR-033）。
// 内容ID として読めなければ MSG-019 を出す（BD-03 2章 URL の直接入力）。

const ID_PATTERN = /^[1-9][0-9]*$/;

export default async function NoticeDetailRoute({
  params,
}: {
  params: Promise<{ contentId: string }>;
}) {
  const { contentId } = await params;
  const id = ID_PATTERN.test(contentId) ? Number(contentId) : NaN;
  return (
    <main>
      {Number.isSafeInteger(id) ? (
        <Route contentId={id} />
      ) : (
        <>
          <TopBar title="知らせ" />
          <EmptyState message={NOTICE_MESSAGES["MSG-019"]} />
        </>
      )}
    </main>
  );
}
