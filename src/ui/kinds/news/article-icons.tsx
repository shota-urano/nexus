// 記事の案内のアイコンのボタンの図（DD-01 M08。BD-03 SCR-003 の 3.2、SCR-003-O07、CR-018）。
// 「読んだ」「未読に戻す」は本、「保存」「保存を外す」はブックマーク、「AI に質問」は吹き出し、
// 「元の記事を開く」は外へ出る矢印（CR-039）。「蔵に入れる」は瓦屋根、小窓、なまこ壁の蔵（CR-050）。全画面の「閉じる」はばつ（CR-041）。
// 既読と保存は、状態が入のときにアイコンを塗る（`filled`）。
// アイコンは SVG をここに書き、外から読み込まない。ボタンの名前は使う側が `aria-label` で付ける。

type IconProps = {
  /** 塗るか（既読の本、保存したブックマーク） */
  filled?: boolean;
};

const SVG_PROPS = {
  viewBox: "0 0 24 24",
  width: 22,
  height: 22,
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  focusable: false,
} as const;

export function BookIcon({ filled = false }: IconProps) {
  return (
    <svg {...SVG_PROPS} fill={filled ? "currentColor" : "none"}>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" />
      <path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5" />
    </svg>
  );
}

export function BookmarkIcon({ filled = false }: IconProps) {
  return (
    <svg {...SVG_PROPS} fill={filled ? "currentColor" : "none"}>
      <path d="M6 3h12v18l-6-4.5L6 21z" />
    </svg>
  );
}

export function KuraIcon({ filled = false }: IconProps) {
  return (
    <svg {...SVG_PROPS} fill="none">
      <path d="M2.5 8.5 12 3l9.5 5.5" strokeWidth={filled ? 2.6 : 1.8} />
      <path d="M5 8.5v12h14v-12" />
      {/* 塗るときは、白壁を塗って小窓を抜く。家の絵（ホーム）と紛れないよう、腰のなまこ壁は線で残す。 */}
      {filled && (
        <path
          d="M5 8 12 4l7 4v6.5H5zM10.25 8.75v3h3.5v-3z"
          fill="currentColor"
          fillRule="evenodd"
          stroke="none"
        />
      )}
      {!filled && <path d="M10.5 9h3v2.5h-3z" strokeWidth={1.4} />}
      <path
        d="M5 14.5h14M5 20.5l4.67-6 4.66 6 4.67-6M5 14.5l4.67 6 4.66-6 4.67 6"
        strokeWidth={1.3}
      />
    </svg>
  );
}

export function ChatIcon() {
  return (
    <svg {...SVG_PROPS} fill="none">
      <path d="M4 5h16v11H9l-5 4z" />
      <path d="M8 9.5h8M8 12.5h5" />
    </svg>
  );
}

export function CloseIcon() {
  return (
    <svg {...SVG_PROPS} fill="none">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function ExternalLinkIcon() {
  return (
    <svg {...SVG_PROPS} fill="none">
      <path d="M14 4h6v6" />
      <path d="M20 4 11 13" />
      <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </svg>
  );
}
