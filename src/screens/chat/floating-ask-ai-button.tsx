import { ChatIcon } from "../../ui/kinds/news/article-icons";

// 画面の右下に固定する「AI に質問」（SCR-005-A09、SCR-013-A09。CR-041）。
// 学習の画面は長く、上の帯に置くとスクロールして戻らないと押せないため、スクロールしても同じ場所に出す。
// 端末の下端の安全な余白の分だけ上げる。下の知らせ（z-40）と AI チャットの面（z-30）はこのボタンの上に重なる。
// ボタンの名前は BD-09 4章の操作の言葉「AI に質問」。押す場所は 44 ピクセル四方以上にする（RD-11 NFR-008）。
export function FloatingAskAiButton({ onClick }: { onClick: () => void }) {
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
