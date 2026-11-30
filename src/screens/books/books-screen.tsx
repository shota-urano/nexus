"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  fetchBooksList,
  fetchBooksMonths,
  putBookSelection,
} from "../../client/books";
import { markOpened } from "../../client/news";
import type {
  BookCandidate,
  BookSelection,
  BooksListDetail,
  BooksMonthSummary,
} from "../../contracts/books";
import type { QuestionTarget } from "../../contracts/chat";
import { type BottomNotice, BottomNotices } from "../../ui/bottom-notices";
import { EmptyState } from "../../ui/empty-state";
import { ChatIcon } from "../../ui/kinds/news/article-icons";
import { ReceivedText } from "../../ui/received-text";
import { ChatSheet } from "../chat/chat-sheet";
import {
  BOOKS_MESSAGES,
  KIND_LABELS,
  LANE_LABELS,
  RECORD_FAILED,
  SELECTION_LABELS,
  monthLabel,
} from "./messages";

// SCR-019 Books（DD-01 M44。BD-03 SCR-019、BD-02 FN-058。CR-036）。
// - 開いたら月の一覧（`listBooksMonths`）を読み、道に内容ID（`?list=`）があればその月、無ければいちばん新しい月の
//   中身（`getBooksList`）を読む（A01）。出した後に `markOpened` を呼ぶ（Explore の新着の印を消すため）。
// - 月のボタン（I01、A02）で月を替える。読み込み中は月を押せない。
// - テーマのまとまりは Essence を先、English を後に、送られた順に並べる（サーバの並び）。
// - 候補ごとに書名、種類、著者、出版年、点数、理由（広げる。A03）、リンク（A06）、選択の3つのボタン（I02、A04）。
//   選んでいるボタンを塗り（`aria-pressed`）、押した候補のボタンは結果が出るまで押せなくする。
//   失敗は MSG-003（操作「記録」）を下の知らせに出し、選択は前のまま。
// - 既読と保存の操作は置かない（Q-136 の答え）。「AI に質問」は月の一覧の全体（対象 `page`）で開く（A05）。
// - 月の一覧が0件なら MSG-069、読めなければ MSG-019。401 のときは何も出さない。

type Phase = "loading" | "ready" | "empty" | "failed" | "unauthorized";

const SELECTIONS: readonly BookSelection[] = ["read", "skip", "undecided"];

function thisYearInJapan(now: Date): number {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).getUTCFullYear();
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export type BooksTopBar = (bar: { action: ReactNode }) => ReactNode;

function undecidedOf(list: BooksListDetail): number {
  return list.groups.reduce(
    (sum, group) =>
      sum + group.candidates.filter((c) => c.selection === "undecided").length,
    0,
  );
}

function totalOf(list: BooksListDetail): number {
  return list.groups.reduce((sum, group) => sum + group.candidates.length, 0);
}

export function BooksScreen({
  initialListId,
  topBar,
}: {
  /** 道の `?list=` の内容ID。無ければ null（いちばん新しい月） */
  initialListId: number | null;
  topBar: BooksTopBar;
}) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [months, setMonths] = useState<BooksMonthSummary[]>([]);
  const [listId, setListId] = useState<number | null>(initialListId);
  const [list, setList] = useState<BooksListDetail | null>(null);
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const pendingRef = useRef<Record<string, boolean>>({});
  const [notices, setNotices] = useState<BottomNotice[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatTarget, setChatTarget] = useState<QuestionTarget | null>(null);
  const thisYear = thisYearInJapan(new Date());
  // 選んだ月の中身がまだ届いていないあいだは読み込み中（月を押せない）。
  const listLoading = list === null || list.contentId !== listId;

  // 月の一覧（A01）。
  useEffect(() => {
    const controller = new AbortController();
    fetchBooksMonths(controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        if (result.status === "unauthorized") return setPhase("unauthorized");
        if (result.status !== "ok") return setPhase("failed");
        setMonths(result.value);
        if (result.value.length === 0) return setPhase("empty");
        setListId((previous) => previous ?? result.value[0].contentId);
        setPhase("ready");
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setPhase("failed");
      },
    );
    return () => controller.abort();
  }, []);

  // 選んだ月の中身（A01、A02）。
  useEffect(() => {
    if (listId === null || phase !== "ready") return;
    const controller = new AbortController();
    fetchBooksList(listId, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        if (result.status === "unauthorized") return setPhase("unauthorized");
        if (result.status !== "ok") {
          setList(null);
          return setPhase("failed");
        }
        setList(result.value);
        void markOpened(result.value.contentId).catch(() => undefined);
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setPhase("failed");
      },
    );
    return () => controller.abort();
  }, [listId, phase]);

  async function select(candidate: BookCandidate, selection: BookSelection) {
    if (list === null || pendingRef.current[candidate.id]) return;
    const contentId = list.contentId;
    pendingRef.current[candidate.id] = true;
    setPending((previous) => ({ ...previous, [candidate.id]: true }));
    let result: Awaited<ReturnType<typeof putBookSelection>>;
    try {
      result = await putBookSelection(contentId, candidate.id, selection);
    } catch {
      result = { status: "failed" };
    }
    pendingRef.current[candidate.id] = false;
    setPending((previous) => ({ ...previous, [candidate.id]: false }));
    if (result.status === "ok") {
      const changed = result.value;
      setList((previous) =>
        previous === null || previous.contentId !== contentId
          ? previous
          : {
              ...previous,
              groups: previous.groups.map((group) => ({
                ...group,
                candidates: group.candidates.map((c) =>
                  c.id === changed.id
                    ? {
                        ...c,
                        selection: changed.selection,
                        selectedAt: changed.selectedAt,
                      }
                    : c,
                ),
              })),
            },
      );
      setNotices((previous) => previous.filter((n) => n.id !== "select"));
    } else if (result.status !== "unauthorized") {
      setNotices((previous) => [
        ...previous.filter((n) => n.id !== "select"),
        { id: "select", kind: "error", text: RECORD_FAILED },
      ]);
    }
  }

  const askButton =
    list === null ? null : (
      <button
        type="button"
        aria-label="AI に質問"
        onClick={() => {
          setChatTarget({ kind: "page", contentId: list.contentId });
          setChatOpen(true);
        }}
        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full border border-hud-line text-hud-text"
      >
        <ChatIcon />
      </button>
    );

  if (phase === "unauthorized") return topBar({ action: null });
  if (phase === "empty") {
    return (
      <>
        {topBar({ action: null })}
        <EmptyState message={BOOKS_MESSAGES["MSG-069"]} />
      </>
    );
  }
  if (phase === "failed") {
    return (
      <>
        {topBar({ action: null })}
        <EmptyState message={BOOKS_MESSAGES["MSG-019"]} />
      </>
    );
  }

  return (
    <>
      {topBar({ action: askButton })}
      <div className="mx-auto flex max-w-[720px] flex-col gap-4 px-4 pt-2 pb-12">
        <nav aria-label="月" className="flex flex-wrap gap-2">
          {months.map((m) => (
            <button
              key={m.contentId}
              type="button"
              aria-pressed={m.contentId === listId}
              disabled={listLoading}
              onClick={() => setListId(m.contentId)}
              className="min-h-11 rounded-full border border-hud-line px-4 text-sm disabled:opacity-60 aria-pressed:bg-hud-amber aria-pressed:font-bold aria-pressed:text-hud-bg"
            >
              {monthLabel(m.month, thisYear)}
            </button>
          ))}
        </nav>

        {list === null || listLoading ? (
          <p role="status" className="py-8 text-center text-sm text-hud-muted">
            読み込み中
          </p>
        ) : (
          <>
            <p className="text-sm text-hud-muted">
              {monthLabel(list.month, thisYear)}の候補{" "}
              <b className="text-hud-text">
                未定 {undecidedOf(list)}件 / 全 {totalOf(list)}件
              </b>
            </p>
            {list.groups.map((group) => (
              <section
                key={`${group.lane}-${group.theme}`}
                aria-label={`${LANE_LABELS[group.lane]}: ${group.theme}`}
                className="flex flex-col gap-3"
              >
                <h2 className="border-b border-hud-line pb-1 text-base font-bold">
                  <span className="text-hud-amber">
                    {LANE_LABELS[group.lane]}
                  </span>
                  : {group.theme}
                </h2>
                <ol className="flex flex-col gap-3">
                  {group.candidates.map((c) => (
                    <li
                      key={c.id}
                      className="rounded-hud border border-hud-line bg-hud-panel px-4 py-3"
                    >
                      <article
                        aria-label={c.title}
                        className="flex flex-col gap-2"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="font-bold leading-snug">{c.title}</h3>
                          <span className="shrink-0 rounded-full border border-hud-line px-2 py-0.5 text-xs text-hud-muted">
                            {KIND_LABELS[c.kind]}
                          </span>
                        </div>
                        {(c.author !== "" ||
                          c.year !== null ||
                          c.score !== null) && (
                          <p className="text-xs text-hud-muted">
                            {[
                              c.author === "" ? null : c.author,
                              c.year === null ? null : `${c.year}年`,
                              c.score === null ? null : `点数 ${c.score}`,
                            ]
                              .filter((part) => part !== null)
                              .join("・")}
                          </p>
                        )}
                        <details>
                          {/* 押せる高さ 44 ピクセル（文字の行 20 と上下 12）。min-h だと閉じたときに下が空く */}
                          <summary className="cursor-pointer py-3 text-sm leading-5">
                            理由
                          </summary>
                          <ReceivedText markdown={c.reasonMd} />
                        </details>
                        {c.url !== null && (
                          <a
                            href={c.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 w-fit items-center text-sm text-hud-amber underline"
                          >
                            開く
                          </a>
                        )}
                        <div
                          role="group"
                          aria-label={`${c.title} の選択`}
                          className="flex flex-wrap gap-2"
                        >
                          {SELECTIONS.map((selection) => (
                            <button
                              key={selection}
                              type="button"
                              aria-pressed={c.selection === selection}
                              disabled={
                                pending[c.id] === true ||
                                c.selection === selection
                              }
                              aria-busy={pending[c.id] === true}
                              onClick={() => void select(c, selection)}
                              className={`min-h-11 rounded-full border px-4 text-sm disabled:cursor-default ${
                                c.selection === selection
                                  ? selection === "read"
                                    ? "border-hud-amber bg-hud-amber font-bold text-hud-bg"
                                    : "border-hud-muted bg-hud-muted font-bold text-hud-bg"
                                  : "border-hud-line"
                              }`}
                            >
                              {SELECTION_LABELS[selection]}
                            </button>
                          ))}
                        </div>
                      </article>
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </>
        )}
      </div>
      <BottomNotices
        notices={notices}
        onClose={(id) =>
          setNotices((previous) => previous.filter((n) => n.id !== id))
        }
      />
      <ChatSheet
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        target={chatTarget}
      />
    </>
  );
}
