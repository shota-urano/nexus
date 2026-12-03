"use client";

import { useState } from "react";
import { ArticleScreen } from "../../../screens/news/article-screen";
import { TopBar } from "../_frame/top-bar";
import { useArticleChat } from "./article-chat";

// 記事の詳細 SCR-003 を全画面で開いたとき（`/news?article={contentId}`）の上の帯と中身（DD-01 M01）。
// 案内の「AI に質問」（SCR-003-A05）を押すと、その記事を対象に AI チャットの面を開く。
// 上の帯はスクロールしても画面の上に残し、「読んだ」とブックマークを上の帯の右に置く（CR-041）。
export function ArticleRoute({ contentId }: { contentId: number | null }) {
  const { askAi, chatSheet } = useArticleChat();
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  return (
    <>
      <TopBar
        title="記事の詳細"
        sticky
        action={<div ref={setHeaderSlot} className="flex shrink-0 gap-1" />}
      />
      <ArticleScreen
        contentId={contentId}
        onAskAi={askAi}
        headerSlot={headerSlot}
      />
      {chatSheet}
    </>
  );
}
