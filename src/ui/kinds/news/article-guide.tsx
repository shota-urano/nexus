import type { ReactNode } from "react";
import type { ArticleDetail } from "../../../contracts/news";
import { formatListDate } from "../../list-date";
import { ReceivedText } from "../../received-text";
import { ExternalLinkIcon } from "./article-icons";
import { splitGuide } from "./guide-sections";
import { NewsImage } from "./news-image";
import { RELATION_TYPE_LABELS } from "./relation-type";

// 記事の案内（DD-01 M08。BD-03 SCR-003 の 3.2、3.3）。画像、テーマと届いた日時、見出し、案内、
// 元の記事を開く操作、既読と保存の操作（画面が `actions` で渡す）、関係のある記事を出す。
// - 見た目は `references/news-galaxy-reference.png` の下の面に合わせ、暗い面の色（Tailwind の hud の色）で、
//   画像を左、テーマと届いた日時と見出しを右に置く。操作（アイコンのボタン）は右上に置き、
//   幅の狭い画面では記事の情報の幅を確保するため下の行の右に移す。
//   関係のある記事は小さい画像付きの行にする（CR-018）。下から出る面でも全画面でも同じ見た目にする。
// - 画像が無いか読み込めなければ、テーマの代わりの絵を出す（SCR-003-O01・O06。CR-025）。
// - 届いた日時は BD-09 5章の日付と時刻で出す（SCR-003-O03）。
// - 案内は届いた文の表示（M07）で出す（SCR-003-O05）。見出しごとにブロックに分け、見出しの下の行に
//   中身を出す（CR-039。分け方は `guide-sections.ts`）。ブロックは枠で囲まず、ブロックの間を空けて
//   見出しで区切る（CR-040）。案内の最後の元の記事へのリンクの行は外し、出どころの名前は届いた日時の
//   後ろに添える。
// - 元の記事は、操作の並びの最後のアイコンのボタン（外へ出る矢印）で端末のブラウザで開く
//   （SCR-003-A07。NEXUS は何もしない。CR-039 で文字のリンクから替えた）。
//   画面が操作を上の帯に置くとき（CR-041）は、`actions` を null、`showSourceLink` を false にして、
//   本文の中の操作の並びを出さない。元の記事を開くボタンは `SourceLinkButton` を上の帯に置く。
// - 関係のある記事は、関係の種類の名前、見出し、根拠（AI の判定として）と、既読か未読かを出す
//   （SCR-003-O06。CR-039）。既読の記事は薄く出し、「既読」と添える。未読の記事は「未読」と印を出す。
//   無いときは欄を出さない（SCR-003 の 3.5）。押すと `onSelectRelated` を呼ぶ（SCR-003-A06）。
// - 押す場所は 44 ピクセル四方以上にする（RD-11 NFR-008）。

// 日本時間の日時（`YYYY-MM-DDTHH:MM:SS.sss+09:00`）を「11月23日（月） 05:30」の形にする。
export function formatDateTime(dateTime: string, thisYear: number): string {
  return `${formatListDate(dateTime.slice(0, 10), thisYear)} ${dateTime.slice(11, 16)}`;
}

// 元の記事を開くボタン（SCR-003-A07）。外へ出る矢印のアイコン。
export function SourceLinkButton({ url }: { url: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="元の記事を開く"
      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-hud-line text-hud-text"
    >
      <ExternalLinkIcon />
    </a>
  );
}

export function ArticleGuide({
  article,
  thisYear,
  actions,
  onSelectRelated,
  showSourceLink = true,
}: {
  article: ArticleDetail;
  /** 今年（日本時間）。日付の書式を決める */
  thisYear: number;
  /** 既読と保存の操作（画面が置く）。上の帯に置くときは null */
  actions: ReactNode;
  onSelectRelated: (contentId: number) => void;
  /** 本文の操作の並びに元の記事を開くボタンを出すか（上の帯に置くときは false。CR-041） */
  showSourceLink?: boolean;
}) {
  const guide = splitGuide(article.guideMd, article.sourceUrl);
  const hasActions =
    showSourceLink || (actions !== null && actions !== undefined);
  return (
    <article className="flex flex-col gap-4 px-4 pb-6 pt-3 text-hud-text">
      {/* 画像と記事の情報と操作の並び。幅の狭い画面（640 ピクセル未満）では操作を下の行の右に移し、
          テーマと届いた日時と見出しの幅を確保する。広い画面では操作を右上に置く。 */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
        <NewsImage
          imageUrl={article.imageUrl}
          theme={article.theme}
          className="aspect-[4/3] w-24 rounded-xl border border-hud-line object-cover sm:w-28"
        />
        <div className="flex min-w-0 flex-col gap-2">
          <p className="flex flex-wrap items-center gap-y-1 pt-2 text-xs text-hud-muted">
            <span className="inline-flex items-center gap-1 rounded-full border border-hud-line px-2 py-0.5 text-hud-amber">
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-hud-amber"
              />
              {article.theme}
            </span>
            <span>
              {" ・ "}
              {formatDateTime(article.receivedAt, thisYear)}
              {guide.sourceName !== null && ` ・ ${guide.sourceName}`}
            </span>
          </p>
          <h3 className="text-lg font-bold leading-snug">{article.title}</h3>
        </div>
        {hasActions && (
          <div className="col-span-2 flex gap-1 justify-self-end sm:col-span-1 sm:col-start-3 sm:row-start-1">
            {actions}
            {showSourceLink && <SourceLinkButton url={article.sourceUrl} />}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-5">
        {guide.sections.map((section, index) => (
          <section key={index} aria-label={section.heading ?? undefined}>
            {section.heading !== null && (
              <h4 className="text-sm font-semibold text-hud-amber">
                {section.heading}
              </h4>
            )}
            {section.bodyMd !== "" && (
              <div className="[&>div>*:first-child]:mt-1 [&>div>*:last-child]:mb-0">
                <ReceivedText
                  markdown={section.bodyMd}
                  linkClassName="inline-flex min-h-11 min-w-11 items-center justify-center text-hud-amber underline underline-offset-2"
                />
              </div>
            )}
          </section>
        ))}
      </div>
      {article.related.length > 0 && (
        <section
          aria-label="関係のある記事"
          className="border-t border-hud-line pt-3"
        >
          <h4 className="text-base font-semibold">関係のある記事</h4>
          <ul className="mt-1 divide-y divide-hud-veil">
            {article.related.map((related) => (
              <li
                key={`${related.direction}-${related.node.contentId}-${related.relationType}`}
              >
                <button
                  type="button"
                  onClick={() => onSelectRelated(related.node.contentId)}
                  data-read={related.node.isRead}
                  className={`flex min-h-11 w-full items-center gap-3 py-2 text-left ${
                    related.node.isRead ? "opacity-60" : ""
                  }`}
                >
                  <NewsImage
                    imageUrl={related.node.imageUrl}
                    theme={related.node.theme}
                    className="aspect-[16/10] w-16 shrink-0 rounded-md object-cover"
                  />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="mr-1 inline-block rounded-full border border-hud-line px-2 text-xs text-hud-amber">
                      {RELATION_TYPE_LABELS[related.relationType]}
                    </span>
                    {related.node.title}
                    <span className="mt-0.5 flex items-center gap-1 text-xs">
                      {related.node.isRead ? (
                        <span className="text-hud-muted">既読</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-hud-amber">
                          <span
                            aria-hidden="true"
                            className="size-1.5 rounded-full bg-hud-amber"
                          />
                          未読
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-xs text-hud-muted">
                      AI の判定: {related.reason}
                    </span>
                  </span>
                  <svg
                    viewBox="0 0 24 24"
                    width={18}
                    height={18}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    focusable="false"
                    className="shrink-0 text-hud-muted"
                  >
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
