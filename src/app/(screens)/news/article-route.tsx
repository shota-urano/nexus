"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CloseIcon } from "../../../ui/kinds/news/article-icons";
import { ArticleScreen } from "../../../screens/news/article-screen";
import { TopBar } from "../_frame/top-bar";
import { useArticleChat } from "./article-chat";

// 記事の詳細 SCR-003 を全画面で開いたとき（`/news?article={contentId}`）の上の帯と中身（DD-01 M01）。
// 案内の「AI に質問」（SCR-003-A05）を押すと、その記事を対象に AI チャットの面を開く。
// 上の帯はスクロールしても画面の上に残し、「読んだ」とブックマーク、「AI に質問」、元の記事を開く、
// 「閉じる」を上の帯の右に置く（CR-041）。「閉じる」は開く前の画面（Inbox、Explore、Library、ホーム）へ
// 戻る。前の画面が無い（URL を直接開いた）ときはホームへ移る。
export function ArticleRoute({ contentId }: { contentId: number | null }) {
  const { askAi, chatSheet } = useArticleChat();
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  const router = useRouter();
  const close = () => {
    if (window.history.length > 1) router.back();
    else router.push("/");
  };
  return (
    <>
      <TopBar
        title="記事の詳細"
        sticky
        hideTitleOnNarrow
        action={
          <div className="ml-auto flex shrink-0 gap-1">
            <div ref={setHeaderSlot} className="flex gap-1" />
            <button
              type="button"
              aria-label="閉じる"
              onClick={close}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-hud-line text-hud-text"
            >
              <CloseIcon />
            </button>
          </div>
        }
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
