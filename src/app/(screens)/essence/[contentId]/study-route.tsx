"use client";

import { useCallback, useState } from "react";
import type { QuestionTarget } from "../../../../contracts/chat";
import { ChatSheet } from "../../../../screens/chat/chat-sheet";
import { EssenceStudyScreen } from "../../../../screens/essence/essence-study-screen";
import { FloatingAskAiButton } from "../../../../screens/chat/floating-ask-ai-button";
import { TopBar } from "../../_frame/top-bar";

// SCR-013 本質の学習の上の帯と中身（DD-01 M01。CR-026）。上の帯に一覧へ戻る操作を置く（CR-041）。
// 右下に固定した「AI に質問」（SCR-013-A09。CR-041）を押すと、
// 教材の全体（`kind: "page"` と内容ID）を対象に AI チャットの面 SCR-006 を下から開く。
// 面は学習の画面の上に重ねるだけなので、閉じても学習の画面の答えと段はそのまま残る。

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
      <TopBar title="Essence" back={{ href: "/essence", label: "一覧へ" }} />
      <EssenceStudyScreen contentId={contentId} />
      <FloatingAskAiButton onClick={askAi} />
      <ChatSheet open={open} onClose={close} target={target} />
    </>
  );
}
