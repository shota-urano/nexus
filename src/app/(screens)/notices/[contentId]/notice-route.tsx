"use client";

import { NoticeScreen } from "../../../../screens/notices/notice-screen";
import { TopBar } from "../../_frame/top-bar";

// SCR-017 知らせの中身の上の帯と中身（DD-01 M01・M40）。上の帯に「知らせ」と「AI に質問」（A06）を置く。
export function NoticeRoute({ contentId }: { contentId: number }) {
  return (
    <NoticeScreen
      contentId={contentId}
      topBar={({ action }) => <TopBar title="知らせ" action={action} />}
    />
  );
}
