"use client";

import Link from "next/link";
import {
  type FormEvent,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  deleteDesignLink,
  designScreenshotPath,
  fetchDesignEntries,
  fetchDesignLinks,
  postDesignLink,
} from "../../client/designs";
import {
  countDesignTastes,
  DESIGN_ENTRY_SOURCE_LABELS,
  DESIGN_LINK_KIND_LABELS,
  DESIGN_LINK_KINDS,
  DESIGN_NOTE_MAX_CHARS,
  type DesignEntryList,
  type DesignEntrySummary,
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
import { PartsTab } from "./parts-tab";
import { PromptsTab } from "./prompts-tab";

// SCR-021 Designs（DD-01 M48。BD-03 SCR-021、BD-02 FN-065、FN-066、FN-069。CR-043、CR-044）。
// 「テイスト別」（A06。初めに開く）と「入れたリンク」（A08）の2つのタブにする（CR-044。Q-163 の AI の案）。
// 3つ目に「パーツ図鑑」（A12）を置く（CR-045。Q-167 の AI の案）。道の `tab=parts` で開くと、初めからこれを開く。
// 4つ目に「頼み方」を置く。道の `tab=prompts` で開くと、初めからこれを開く。
// 共有かブックマークレットで URL を付けて開いたときは「入れたリンク」を開く。
// 「テイスト別」: テイストの名前と数（O08）で絞り、スクリーンショットの並び（O09）から1件を開く（A07。SCR-022）。
// 「入れたリンク」:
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

type EntriesState =
  | { phase: "loading" }
  | { phase: "ready"; list: DesignEntryList }
  | { phase: "failed" }
  | { phase: "unauthorized" };

export type DesignsTab = "tastes" | "links" | "parts" | "prompts";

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
  initialTaste = null,
  initialTab,
}: {
  // 共有かブックマークレットの道の値から選んだ URL（`pickSharedUrl`）。無ければ null。
  sharedUrl?: string | null;
  // 道の `taste`（SCR-022 のテイストの名前から戻るとき）。無ければ null。
  initialTaste?: string | null;
  // 初めに開くタブ。省くと、共有の URL があれば「入れたリンク」、無ければ「テイスト別」。
  initialTab?: DesignsTab;
}) {
  const [tab, setTab] = useState<DesignsTab>(
    initialTab ?? (sharedUrl === null ? "tastes" : "links"),
  );
  // タブの中身は初めて開いたときに作り（読むのもそのとき）、その後はタブを替えても残す
  // （打ちかけの欄と絞り込みを消さないため）。
  const [opened, setOpened] = useState<ReadonlySet<DesignsTab>>(
    () => new Set([tab]),
  );
  // 「入れたリンク」で消したリンクの番号。「テイスト別」からもその解析結果を除く（リンクを消すと
  // 解析結果も消える。RD-03 R64）。遅れて届いた一覧にも当てるため、描くときに除く。
  const [deletedLinks, setDeletedLinks] = useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const open = (next: DesignsTab) => {
    setTab(next);
    setOpened((current) => new Set(current).add(next));
  };
  // 幅 390 で4つの名前がそれぞれ1行に収まるよう、狭い幅では名前の長さに合わせて幅を分ける。
  const tabClass = (selected: boolean) =>
    `min-h-11 flex-auto rounded-hud border px-1 text-sm sm:flex-1 sm:px-3 ${
      selected
        ? "border-hud-amber bg-hud-amber/20 font-bold text-hud-amber"
        : "border-hud-line text-hud-muted"
    }`;
  return (
    <div className="mx-auto flex max-w-[1080px] flex-col gap-4 px-4 pb-28">
      <div
        role="tablist"
        aria-label="Designs の見方"
        className="mx-auto flex w-full max-w-[720px] gap-1 sm:gap-2"
      >
        <button
          type="button"
          role="tab"
          id="designs-tab-tastes"
          aria-selected={tab === "tastes"}
          aria-controls="designs-panel-tastes"
          onClick={() => open("tastes")}
          className={tabClass(tab === "tastes")}
        >
          テイスト別
        </button>
        <button
          type="button"
          role="tab"
          id="designs-tab-links"
          aria-selected={tab === "links"}
          aria-controls="designs-panel-links"
          onClick={() => open("links")}
          className={tabClass(tab === "links")}
        >
          入れたリンク
        </button>
        <button
          type="button"
          role="tab"
          id="designs-tab-parts"
          aria-selected={tab === "parts"}
          aria-controls="designs-panel-parts"
          onClick={() => open("parts")}
          className={tabClass(tab === "parts")}
        >
          パーツ図鑑
        </button>
        <button
          type="button"
          role="tab"
          id="designs-tab-prompts"
          aria-selected={tab === "prompts"}
          aria-controls="designs-panel-prompts"
          onClick={() => open("prompts")}
          className={tabClass(tab === "prompts")}
        >
          頼み方
        </button>
      </div>
      {opened.has("tastes") && (
        <div
          role="tabpanel"
          id="designs-panel-tastes"
          aria-labelledby="designs-tab-tastes"
          hidden={tab !== "tastes"}
        >
          <TastesTab initialTaste={initialTaste} deletedLinks={deletedLinks} />
        </div>
      )}
      {opened.has("links") && (
        <div
          role="tabpanel"
          id="designs-panel-links"
          aria-labelledby="designs-tab-links"
          hidden={tab !== "links"}
        >
          <LinksTab
            sharedUrl={sharedUrl}
            onDeleted={(designId) =>
              setDeletedLinks((current) => new Set(current).add(designId))
            }
          />
        </div>
      )}
      {opened.has("parts") && (
        <div
          role="tabpanel"
          id="designs-panel-parts"
          aria-labelledby="designs-tab-parts"
          hidden={tab !== "parts"}
        >
          <PartsTab />
        </div>
      )}
      {opened.has("prompts") && (
        <div
          role="tabpanel"
          id="designs-panel-prompts"
          aria-labelledby="designs-tab-prompts"
          hidden={tab !== "prompts"}
        >
          <PromptsTab />
        </div>
      )}
    </div>
  );
}

// テイスト別（SCR-021-O08、O09、A06、A07。FN-069。CR-044）。
function TastesTab({
  initialTaste,
  deletedLinks,
}: {
  initialTaste: string | null;
  deletedLinks: ReadonlySet<number>;
}) {
  const [state, setState] = useState<EntriesState>({ phase: "loading" });
  const [taste, setTaste] = useState<string | null>(initialTaste);

  useEffect(() => {
    const controller = new AbortController();
    fetchDesignEntries(controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        if (result.status === "ok") {
          setState({ phase: "ready", list: result.value });
        } else if (result.status === "unauthorized") {
          setState({ phase: "unauthorized" });
        } else {
          setState({ phase: "failed" });
        }
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setState({ phase: "failed" });
      },
    );
    return () => controller.abort();
  }, []);

  // 選んだテイストを道の `taste` に写す（読み直しと、詳細から戻ったときに同じ絞り込みで開くため）。
  const choose = (next: string | null) => {
    setTaste(next);
    const params = new URLSearchParams(window.location.search);
    if (next === null) params.delete("taste");
    else params.set("taste", next);
    const rest = params.toString();
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${rest === "" ? "" : `?${rest}`}${window.location.hash}`,
    );
  };

  if (state.phase === "unauthorized") return null;
  if (state.phase === "loading") return <WaitMark />;
  if (state.phase === "failed") {
    return <EmptyState message={DESIGN_MESSAGES["MSG-019"]} />;
  }
  const items = state.list.items.filter(
    (item) => item.designId === null || !deletedLinks.has(item.designId),
  );
  const tastes =
    items.length === state.list.items.length
      ? state.list.tastes
      : countDesignTastes(items);
  if (items.length === 0) {
    return <EmptyState message={DESIGN_MESSAGES["MSG-081"]} />;
  }
  // 道のテイストが一覧に無ければ「すべて」にする。
  const active = tastes.some((t) => t.key === taste) ? taste : null;
  const shown =
    active === null
      ? items
      : items.filter((item) => item.tastes.some((t) => t.key === active));
  const chipClass = (selected: boolean) =>
    `inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border px-3 text-sm ${
      selected
        ? "border-hud-amber bg-hud-amber/20 font-bold text-hud-amber"
        : "border-hud-line"
    }`;
  return (
    <div className="flex flex-col gap-3">
      <div
        role="group"
        aria-label="テイスト"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
      >
        <button
          type="button"
          aria-pressed={active === null}
          onClick={() => choose(null)}
          className={chipClass(active === null)}
        >
          すべて <span className="text-xs text-hud-muted">{items.length}</span>
        </button>
        {tastes.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={active === t.key}
            onClick={() => choose(t.key)}
            className={chipClass(active === t.key)}
          >
            {t.name} <span className="text-xs text-hud-muted">{t.count}</span>
          </button>
        ))}
      </div>
      <ul
        aria-label="解析したデザイン"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3"
      >
        {shown.map((item) => (
          <EntryCard key={item.entryId} item={item} />
        ))}
      </ul>
    </div>
  );
}

function EntryCard({ item }: { item: DesignEntrySummary }) {
  return (
    <li data-testid="design-entry-card">
      <Link
        href={`/designs/entries/${item.entryId}`}
        className="flex h-full flex-col overflow-hidden rounded-hud border border-hud-line bg-hud-panel"
      >
        <div className="aspect-[4/3] w-full overflow-hidden border-b border-hud-line bg-hud-field">
          {item.hasScreenshot ? (
            // 縮めた画像を端末の鍵で読む。見えるところに来てから読む（BD-03 SCR-021 3.2）。
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={designScreenshotPath(item)}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover object-top"
            />
          ) : (
            <span className="flex h-full items-center justify-center px-2 text-center text-sm text-hud-muted">
              {hostOf(item.url)}
            </span>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1 px-2 py-2">
          <span className="line-clamp-2 text-sm font-bold leading-snug">
            {item.title}
          </span>
          <span className="truncate text-xs text-hud-muted">
            {hostOf(item.url)}
          </span>
          <span className="mt-auto flex flex-wrap gap-1 text-xs">
            <span className="rounded-full border border-hud-line px-2">
              {DESIGN_LINK_KIND_LABELS[item.kind]}
            </span>
            {item.source === "nexus" && (
              <span className="rounded-full border border-hud-amber px-2 text-hud-amber">
                {DESIGN_ENTRY_SOURCE_LABELS.nexus}
              </span>
            )}
          </span>
        </div>
      </Link>
    </li>
  );
}

// 入れたリンク（SCR-021-I01〜I03、O01〜O07、A01〜A05。FN-065、FN-066。CR-043）。
function LinksTab({
  sharedUrl,
  onDeleted,
}: {
  sharedUrl: string | null;
  // 消せたときに呼ぶ（「テイスト別」から解析結果を除くため）。
  onDeleted: (designId: number) => void;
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
      onDeleted(designId);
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
    <div className="mx-auto flex max-w-[720px] flex-col gap-4">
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
            種類（選ばなくてもよい。vogue が見分けます）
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
              解析待ち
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
        {item.entryId !== null && (
          <Link
            href={`/designs/entries/${item.entryId}`}
            className="inline-flex min-h-11 items-center self-start text-sm text-hud-amber underline"
          >
            解析を見る
          </Link>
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
