"use client";

import { useState } from "react";
import { newsImageSrc } from "./own-image";
import { fallbackImageFor } from "./theme-image";

// 記事の画像（DD-01 M08。BD-03 SCR-001 3.2 の記事の代わりの絵。CR-025）。
// - 画像の URL があれば、その画像を記事のサイトから直に読む（RD-12 T12。Next.js の画像の最適化を通さない）。
//   NEXUS の中の絵を指す URL（X のブックマーク由来の記事の絵）は、同じオリジンの道にして読む（`own-image.ts`）。
// - URL が無いか、読み込みに失敗したら、テーマの代わりの絵（`public/img/news/`）を出す。
// - 飾りとして出す（`alt` は空）。見出しは画像の隣に文字で出る。
export function NewsImage({
  imageUrl,
  theme,
  className,
}: {
  imageUrl: string | null;
  /** 記事のテーマ。代わりの絵を決める */
  theme: string;
  className?: string;
}) {
  // 読み込みに失敗した URL。URL が替わったら、新しい URL をもう一度読む。
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (imageUrl === null || failedUrl === imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={fallbackImageFor(theme)}
        alt=""
        data-news-image="fallback"
        className={`${className ?? ""} bg-[#0b0f17]`}
      />
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={newsImageSrc(imageUrl)}
      alt=""
      referrerPolicy="no-referrer"
      data-news-image="article"
      onError={() => setFailedUrl(imageUrl)}
      className={className}
    />
  );
}
