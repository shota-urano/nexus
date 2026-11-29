"use client";

import { useState } from "react";
import { ReceivedText } from "../../received-text";

// 本質のレッスンと4コマの画像（DD-01 M08。BD-03 SCR-013 3.2、O03、O04。CR-026）。
// 4コマの画像は、レッスンの「今日の問い」の段落の直後に置く（sharpen の `lesson.html` と同じ位置）。
// 見つからなければレッスンの前に置く。読み込めなければ画像の場所を出さない（BD-02 FN-032）。

// 「今日の問い」の段落の終わりで、レッスンを前と後に分ける。見つからなければ前は空。
export function splitAtQuestion(lessonMd: string): {
  before: string;
  after: string;
} {
  const start = lessonMd.indexOf("今日の問い");
  if (start < 0) return { before: "", after: lessonMd };
  const end = lessonMd.indexOf("\n\n", start);
  if (end < 0) return { before: lessonMd, after: "" };
  return { before: lessonMd.slice(0, end), after: lessonMd.slice(end + 2) };
}

export function EssenceLesson({
  lessonMd,
  imageSrc,
}: {
  lessonMd: string;
  /** 4コマの画像の道。無い日は null */
  imageSrc: string | null;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const { before, after } = splitAtQuestion(lessonMd);
  const showImage = imageSrc !== null && !imageFailed;
  return (
    <div>
      {before !== "" && <ReceivedText markdown={before} />}
      {showImage && (
        // 画像は NEXUS が返す本質の4コマで、Next.js の画像の最適化を通さない。
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageSrc}
          alt="今日の場面の4コマ"
          onError={() => setImageFailed(true)}
          className="my-4 block h-auto w-full max-w-[720px] rounded-lg border border-white/15"
        />
      )}
      {after !== "" && <ReceivedText markdown={after} />}
    </div>
  );
}
