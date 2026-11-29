"use client";

import { useCallback, useState } from "react";
import type { QuestionTarget } from "../../../../contracts/chat";
import { ChatSheet } from "../../../../screens/chat/chat-sheet";
import { EssenceStudyScreen } from "../../../../screens/essence/essence-study-screen";
import { TopBar } from "../../_frame/top-bar";

// SCR-013 本質の学習の上の帯と中身（DD-01 M01。CR-026）。上の帯の「AI に質問」（SCR-013-A09）を押すと、
// 教材の全体（`kind: "page"` と内容ID）を対象に AI チャットの面 SCR-006 を下から開く。
// 面は学習の画面の上に重ねるだけなので、閉じても学習の画面の答えと段はそのまま残る。

function AskAiButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-4"
    >
      AI に質問
    </button>
  );
}

export function EssenceStudyRoute({ contentId }: { contentId: number }) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<QuestionTarget | null>(null);
  const askAi = () => {
    setTarget({ kind: "page", contentId });
    setOpen(true);
  };
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <TopBar title="Essence" action={<AskAiButton onClick={askAi} />} />
      <EssenceStudyScreen contentId={contentId} />
      <ChatSheet open={open} onClose={close} target={target} />
    </>
  );
}
