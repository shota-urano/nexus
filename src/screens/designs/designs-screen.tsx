"use client";

import {
  type FormEvent,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  deleteDesignLink,
  fetchDesignLinks,
  postDesignLink,
} from "../../client/designs";
import {
  DESIGN_LINK_KIND_LABELS,
  DESIGN_LINK_KINDS,
  DESIGN_NOTE_MAX_CHARS,
  type DesignLink,
  type DesignLinkKind,
  isDesignUrl,
  pickSharedUrl,
} from "../../contracts/designs";
import { type BottomNotice, BottomNotices } from "../../ui/bottom-notices";
import { EmptyState } from "../../ui/empty-state";
import { formatListDate } from "../../ui/list-date";
import { dateOfDateTime } from "../lists/content-list";
import { WaitMark } from "../notices/notices-screen";
import { DESIGN_MESSAGES, designFailedMessage } from "./messages";

// SCR-021 Designs（DD-01 M48。BD-03 SCR-021、BD-02 FN-065、FN-066。CR-043）。
// - 上に URL（I01）、一言のメモ（I02）、種類（I03。もう一度押すと外れる）の欄と「残す」（A02）を置く。
//   欄は一覧の読み込みを待たずに使える。
// - 下に残したリンク（O01）を新しい順に出す。行には場所の名前と URL（O02。押すと別のタブで開く。A04）、
//   種類（O03）、メモ（O04）、解析済みか（O05）と残した日、AI の一言（O06）、「消す」（A03）を出す。
// - 共有（manifest の `share_target`）とブックマークレットで開いたときは、道の `url`、`text`、`title` から
//   URL の欄を埋め、道から消す（DD-02 FN-066 手順 5）。
// - 一番下の「ほかの入れ方」（O07）に、Android の共有の使い方とブックマークレットを置く。

type ListState =
  | { phase: "loading" }
  | { phase: "ready"; items: DesignLink[] }
  | { phase: "failed" }
  | { phase: "unauthorized" };

const buttonClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-hud border border-hud-line px-3 text-sm disabled:opacity-50";
const mainButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-hud border border-hud-amber bg-hud-amber/20 px-4 text-sm font-bold disabled:opacity-50";
const fieldClass =
  "w-full rounded-lg border border-hud-line bg-hud-field px-3 text-base text-hud-text";

function thisYearInJapan(now: Date): number {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).getUTCFullYear();
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

// 場所の名前（O02）。URL のホストの名前から `www.` を除く。読めなければ URL のまま。
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return url;
  }
}

// ブックマークレットの文（O07）。今のページの URL と題を付けて、NEXUS の `/designs` を別のタブで開く。
export function bookmarkletOf(origin: string): string {
  return `javascript:(()=>{window.open(${JSON.stringify(`${origin}/designs`)}+'?url='+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title))})()`;
}

let noticeSeq = 0;

const noSubscribe = () => () => undefined;

export function DesignsScreen({
  sharedUrl = null,
}: {
  // 共有かブックマークレットの道の値から選んだ URL（`pickSharedUrl`）。無ければ null。
  sharedUrl?: string | null;
}) {
  const [list, setList] = useState<ListState>({ phase: "loading" });
  const [url, setUrl] = useState(sharedUrl ?? "");
  const [note, setNote] = useState("");
  const [kind, setKind] = useState<DesignLinkKind | null>(null);
  const [saving, setSaving] = useState(false);
  const [urlError, setUrlError] = useState(false);
  const [deleting, setDeleting] = useState<ReadonlySet<number>>(new Set());
  const [notices, setNotices] = useState<BottomNotice[]>([]);
  // ブックマークレットを作る NEXUS のオリジン。サーバの描画では空。
  const origin = useSyncExternalStore(
    noSubscribe,
    () => window.location.origin,
    () => "",
  );
  const urlRef = useRef<HTMLInputElement>(null);
  // 一覧を読み終える前に残したリンク。読み終えたら一覧の先頭に足す（FN-065 手順 4）。
  const savedBeforeLoad = useRef<DesignLink[]>([]);
  const listLoaded = useRef(false);
  // 一覧を読み終える前に消した番号。遅れて届いた一覧からも除く。
  const deletedBeforeLoad = useRef<Set<number>>(new Set());
  // 画面に出す分。一覧が読み込み中か読めなかったときは、一覧の場所の上にこれを出す。
  const [early, setEarly] = useState<DesignLink[]>([]);

  const notify = (kindOf: BottomNotice["kind"], text: string) => {
    noticeSeq += 1;
    const id = `design-${noticeSeq}`;
    setNotices((current) => [
      ...current.filter((notice) => notice.text !== text),
      { id, kind: kindOf, text },
    ]);
  };

  // 共有かブックマークレットで開いたら、道の値は欄に入れてあるので、道から消す（FN-066 手順 5。
  // 読み直しで同じ値を入れ直さないため）。
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.has("url") && !params.has("text") && !params.has("title")) {
      return;
    }
    params.delete("url");
    params.delete("text");
    params.delete("title");
    const rest = params.toString();
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${rest === "" ? "" : `?${rest}`}${window.location.hash}`,
    );
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchDesignLinks(controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        if (result.status === "ok") {
          const early = savedBeforeLoad.current;
          savedBeforeLoad.current = [];
          listLoaded.current = true;
          setEarly([]);
          setList({
            phase: "ready",
            items: [
              ...early,
              ...result.value.filter(
                (item) =>
                  !early.some((e) => e.designId === item.designId) &&
                  !deletedBeforeLoad.current.has(item.designId),
              ),
            ],
          });
        } else if (result.status === "unauthorized") {
          setList({ phase: "unauthorized" });
        } else {
          setList({ phase: "failed" });
        }
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setList({ phase: "failed" });
      },
    );
    return () => controller.abort();
  }, []);

  const putFirst = (item: DesignLink) => {
    if (!listLoaded.current) {
      savedBeforeLoad.current = [
        item,
        ...savedBeforeLoad.current.filter(
          (other) => other.designId !== item.designId,
        ),
      ];
      setEarly(savedBeforeLoad.current);
    }
    setList((current) =>
      current.phase === "ready"
        ? {
            phase: "ready",
            items: [
              item,
              ...current.items.filter(
                (other) => other.designId !== item.designId,
              ),
            ],
          }
        : current,
    );
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const trimmed = url.trim();
    if (!isDesignUrl(trimmed)) {
      setUrlError(true);
      urlRef.current?.focus();
      return;
    }
    setUrlError(false);
    setSaving(true);
    const result = await postDesignLink({
      url: trimmed,
      ...(note.trim() === "" ? {} : { note }),
      ...(kind === null ? {} : { kind }),
    });
    setSaving(false);
    if (result.status === "ok") {
      putFirst(result.value.item);
      // 待っている間に打ち直した欄は消さない。送った値のままの欄だけ空にする。
      setUrl((current) => (current === url ? "" : current));
      setNote((current) => (current === note ? "" : current));
      setKind((current) => (current === kind ? null : current));
      // 前の知らせ（失敗と重なり）は、残せたので消す。
      setNotices([]);
      if (result.value.duplicate) notify("info", DESIGN_MESSAGES["MSG-080"]);
      return;
    }
    if (result.status === "unauthorized") return;
    if (result.status === "bad_url") {
      setUrlError(true);
      return;
    }
    notify("error", designFailedMessage("残す"));
  };

  const remove = async (designId: number) => {
    if (deleting.has(designId)) return;
    setDeleting((current) => new Set(current).add(designId));
    const result = await deleteDesignLink(designId);
    setDeleting((current) => {
      const next = new Set(current);
      next.delete(designId);
      return next;
    });
    if (result.status === "ok") {
      if (!listLoaded.current) deletedBeforeLoad.current.add(designId);
      savedBeforeLoad.current = savedBeforeLoad.current.filter(
        (item) => item.designId !== designId,
      );
      setEarly((current) =>
        current.filter((item) => item.designId !== designId),
      );
      setList((current) =>
        current.phase === "ready"
          ? {
              phase: "ready",
              items: current.items.filter((item) => item.designId !== designId),
            }
          : current,
      );
      return;
    }
    if (result.status === "unauthorized") return;
    notify("error", designFailedMessage("消す"));
  };

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const picked = pickSharedUrl({ text }) ?? text.trim();
      if (picked !== "") {
        setUrl(picked);
        setUrlError(false);
      }
    } catch {
      // 読めなければ何もしない（SCR-021-A05）。
    }
  };

  return (
    <div className="mx-auto flex max-w-[720px] flex-col gap-4 px-4 pb-28">
      {/* URL の形はブラウザでなく画面が確かめ、MSG-079 を欄の下に出す（noValidate）。 */}
      <form
        noValidate
        onSubmit={save}
        aria-label="デザインのリンクを残す"
        className="flex flex-col gap-3"
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="design-url" className="text-sm text-hud-muted">
            URL
          </label>
          <div className="flex gap-2">
            <input
              ref={urlRef}
              id="design-url"
              // 欄が空なら開いてすぐ打てるようにする（BD-03 SCR-021 3.2）。
              autoFocus={sharedUrl === null}
              type="url"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder="https://"
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
                setUrlError(false);
              }}
              aria-invalid={urlError}
              aria-describedby={urlError ? "design-url-error" : undefined}
              className={`${fieldClass} min-h-11 flex-1`}
            />
            <button type="button" onClick={paste} className={buttonClass}>
              貼る
            </button>
          </div>
          {urlError && (
            <p
              id="design-url-error"
              role="alert"
              className="text-sm text-hud-warn"
            >
              {DESIGN_MESSAGES["MSG-079"]}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="design-note" className="text-sm text-hud-muted">
            一言のメモ（なくてもよい）
          </label>
          <textarea
            id="design-note"
            rows={2}
            maxLength={DESIGN_NOTE_MAX_CHARS}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            className={`${fieldClass} py-2`}
          />
        </div>
        <fieldset className="flex flex-col gap-1">
          <legend className="pb-1 text-sm text-hud-muted">
            種類（選ばなくてもよい。後で AI が見分けます）
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {DESIGN_LINK_KINDS.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={kind === value}
                onClick={() => setKind(kind === value ? null : value)}
                className={`min-h-11 rounded-hud border px-2 text-sm ${
                  kind === value
                    ? "border-hud-amber font-bold text-hud-amber"
                    : "border-hud-line"
                }`}
              >
                {DESIGN_LINK_KIND_LABELS[value]}
              </button>
            ))}
          </div>
        </fieldset>
        <button
          type="submit"
          disabled={saving || url.trim() === ""}
          className={mainButtonClass}
        >
          残す
        </button>
      </form>

      <section aria-label="残したリンク" className="flex flex-col gap-2">
        <h2 className="text-sm text-hud-muted">残したリンク</h2>
        <DesignList
          list={list}
          early={early}
          deleting={deleting}
          onDelete={(designId) => void remove(designId)}
        />
      </section>

      <OtherWays origin={origin} />

      <BottomNotices
        notices={notices}
        onClose={(id) =>
          setNotices((current) => current.filter((notice) => notice.id !== id))
        }
      />
    </div>
  );
}

function DesignList({
  list,
  early,
  deleting,
  onDelete,
}: {
  list: ListState;
  // 一覧を読み終える前に残したリンク（読み込み中か読めなかったときに出す）。
  early: DesignLink[];
  deleting: ReadonlySet<number>;
  onDelete: (designId: number) => void;
}) {
  if (list.phase === "unauthorized") return null;
  const rows = (items: DesignLink[]) => (
    <DesignRows items={items} deleting={deleting} onDelete={onDelete} />
  );
  if (list.phase === "loading") {
    return (
      <>
        {early.length > 0 && rows(early)}
        <WaitMark />
      </>
    );
  }
  if (list.phase === "failed") {
    return (
      <>
        {early.length > 0 && rows(early)}
        <EmptyState message={DESIGN_MESSAGES["MSG-019"]} />
      </>
    );
  }
  if (list.items.length === 0) {
    return <EmptyState message={DESIGN_MESSAGES["MSG-078"]} />;
  }
  return rows(list.items);
}

function DesignRows({
  items,
  deleting,
  onDelete,
}: {
  items: DesignLink[];
  deleting: ReadonlySet<number>;
  onDelete: (designId: number) => void;
}) {
  const thisYear = thisYearInJapan(new Date());
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item) => (
        <DesignRow
          key={item.designId}
          item={item}
          thisYear={thisYear}
          deleting={deleting.has(item.designId)}
          onDelete={() => onDelete(item.designId)}
        />
      ))}
    </ul>
  );
}

function DesignRow({
  item,
  thisYear,
  deleting,
  onDelete,
}: {
  item: DesignLink;
  thisYear: number;
  deleting: boolean;
  onDelete: () => void;
}) {
  const kindLabel =
    item.kind !== null
      ? DESIGN_LINK_KIND_LABELS[item.kind]
      : item.detectedKind !== null
        ? `AI: ${DESIGN_LINK_KIND_LABELS[item.detectedKind]}`
        : null;
  return (
    <li
      data-testid="design-row"
      className="flex items-start gap-3 rounded-hud border border-hud-line bg-hud-panel px-4 py-3"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-11 min-w-0 flex-col justify-center"
        >
          <span className="truncate font-bold">{hostOf(item.url)}</span>
          <span className="truncate text-xs text-hud-muted">{item.url}</span>
        </a>
        <p className="flex flex-wrap items-center gap-2 text-xs">
          {kindLabel !== null && (
            <span className="rounded-full border border-hud-line px-2">
              {kindLabel}
            </span>
          )}
          {item.analyzedAt !== null ? (
            <span className="rounded-full border border-hud-amber px-2 font-bold text-hud-amber">
              解析済み
            </span>
          ) : (
            <span className="rounded-full border border-hud-line px-2 text-hud-muted">
              未解析
            </span>
          )}
          <span className="text-hud-muted">
            {formatListDate(dateOfDateTime(item.createdAt), thisYear)}
          </span>
        </p>
        {item.note !== "" && (
          <p className="whitespace-pre-wrap break-words text-sm">{item.note}</p>
        )}
        {item.resultNote !== null && item.resultNote !== "" && (
          <p className="break-words text-sm text-hud-muted">
            AI: {item.resultNote}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onDelete}
        disabled={deleting}
        className={`${buttonClass} shrink-0`}
      >
        消す
      </button>
    </li>
  );
}

function OtherWays({ origin }: { origin: string }) {
  const [copied, setCopied] = useState(false);
  const bookmarklet = origin === "" ? "" : bookmarkletOf(origin);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(bookmarklet);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <details className="rounded-hud border border-hud-line px-4 py-2 text-sm">
      <summary className="flex min-h-11 cursor-pointer items-center">
        ほかの入れ方
      </summary>
      <div className="flex flex-col gap-3 pb-2">
        <div className="flex flex-col gap-1">
          <h3 className="font-bold">Android の共有から</h3>
          <p className="leading-relaxed text-hud-muted">
            {
              "ホーム画面に入れた NEXUS は、ブラウザの「共有」の送り先に出ます。気になったページで「共有」を押して NEXUS を選ぶと、この画面が開き、URL が欄に入ります。"
            }
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <h3 className="font-bold">ブックマークレット（iPad、PC）</h3>
          <p className="leading-relaxed text-hud-muted">
            {
              "下の文を写して、ブラウザのブックマークの URL に貼ります。気になったページでそのブックマークを開くと、この画面が別のタブで開き、URL が欄に入ります。Safari で使うときは、Safari でも NEXUS の端末の登録が要ります。"
            }
          </p>
          <code className="block break-all rounded-lg border border-hud-line bg-hud-field px-3 py-2 text-xs">
            {bookmarklet}
          </code>
          <button
            type="button"
            onClick={() => void copy()}
            disabled={bookmarklet === ""}
            className={`${buttonClass} self-start`}
          >
            {copied ? "写しました" : "写す"}
          </button>
        </div>
      </div>
    </details>
  );
}
