"use client";

import { useEffect, useState } from "react";
import { ChatIcon } from "../../ui/kinds/news/article-icons";

// 画面の右下に固定する「AI に質問」（SCR-005-A09、SCR-013-A09。CR-041）。
// 学習の画面は長く、上の帯に置くとスクロールして戻らないと押せないため、スクロールしても同じ場所に出す。
// 端末の下端の安全な余白の分だけ上げる。下の知らせ（z-40）と AI チャットの面（z-30）はこのボタンの上に重なる。
// ボタンの名前は BD-09 4章の操作の言葉「AI に質問」。押す場所は 44 ピクセル四方以上にする（RD-11 NFR-008）。
// 文字を入れる欄（答えの欄など）に入っている間は出さない（CR-042。スマートフォンでは欄の右下や、
// キーボードのすぐ上の欄に重なり、打った文字と欄を押す場所を隠すため）。欄から出ると、また出す。
// 学習の画面の終わりのボタンは、画面の下の余白（pb-28）でこのボタンと重ならない所まで上げられる。

function isTextField(element: Element | null): boolean {
  if (element === null) return false;
  if (element instanceof HTMLTextAreaElement) return true;
  if (element instanceof HTMLInputElement) {
    return ![
      "button",
      "checkbox",
      "radio",
      "submit",
      "reset",
      "range",
      "file",
      "color",
      "image",
    ].includes(element.type);
  }
  return element instanceof HTMLElement && element.isContentEditable;
}

export function FloatingAskAiButton({ onClick }: { onClick: () => void }) {
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    const update = () => setTyping(isTextField(document.activeElement));
    update();
    // focusout の時点では次の要素にまだ移っていないので、移った後に確かめる。
    const later = () => setTimeout(update, 0);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", later);
    return () => {
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", later);
    };
  }, []);

  if (typing) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 inline-flex min-h-12 min-w-11 items-center justify-center gap-2 rounded-full border border-hud-amber bg-hud-bar px-5 text-hud-amber shadow-lg shadow-hud-amber/20 backdrop-blur-md"
    >
      <ChatIcon />
      AI に質問
    </button>
  );
}
