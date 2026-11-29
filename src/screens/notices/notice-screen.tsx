"use client";

import { type ReactNode, useCallback, useEffect, useState } from "react";
import { markOpened, setRead, setSaved } from "../../client/news";
import { fetchNotice } from "../../client/notice";
import type { QuestionTarget } from "../../contracts/chat";
import type { ContentState } from "../../contracts/news";
import type { NoticeDetail } from "../../contracts/notice";
import { type BottomNotice, BottomNotices } from "../../ui/bottom-notices";
import { EmptyState } from "../../ui/empty-state";
import {
  BookIcon,
  BookmarkIcon,
  ChatIcon,
} from "../../ui/kinds/news/article-icons";
import { formatListDate } from "../../ui/list-date";
import { ReceivedText } from "../../ui/received-text";
import { ChatSheet } from "../chat/chat-sheet";
import {
  NOTICE_MESSAGES,
  NOTICE_SENDER_LABELS,
  type StateOperation,
  stateFailedMessage,
} from "./messages";
import { LevelTag, SeverityTag, WaitMark } from "./notices-screen";

// SCR-017 知らせの中身（DD-01 M40。BD-03 SCR-017、BD-02 FN-050。CR-033）。
// - 開いたら `getNotice` で読み（SCR-017-A03）、出した後に `markOpened` を呼ぶ。
// - 重さ、危険度（あれば。O09）、送り元、最初に届いた日と、置き換わっていれば最後に届いた日、見出し、本文（Markdown。リンクは
//   元のページ）を出す（O06〜O09）。
// - 「読んだ」「未読に戻す」「保存」「保存を外す」は週報（SCR-011）と同じアイコンのボタン（A04、A05）。
//   ホームの知らせの行は、読んでいない要対応の数なので、「読んだ」を押すと減る。
// - 「AI に質問」は知らせの全体（対象 `page`）で AI チャットを開く（A06。案の Q-F3 の答え）。
// - 無い内容は MSG-019、読めなければ MSG-019。401 のときは何も出さない。

type Phase = "loading" | "ready" | "notFound" | "failed" | "unauthorized";
type StateAction = "read" | "saved";
type StateSource = "opened" | StateAction;

const FIELDS_OF: Record<StateSource, readonly (keyof ContentState)[]> = {
  opened: ["isNew"],
  read: ["isRead"],
  saved: ["isSaved", "savedAt"],
};

function thisYearInJapan(now: Date): number {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).getUTCFullYear();
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export type NoticeTopBar = (bar: { action: ReactNode }) => ReactNode;

export function NoticeScreen({
  contentId,
  topBar,
}: {
  contentId: number;
  topBar: NoticeTopBar;
}) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [notice, setNotice] = useState<NoticeDetail | null>(null);
  const [pending, setPending] = useState<Record<StateAction, boolean>>({
    read: false,
    saved: false,
  });
  const [notices, setNotices] = useState<BottomNotice[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatTarget, setChatTarget] = useState<QuestionTarget | null>(null);

  const applyState = useCallback((source: StateSource, state: ContentState) => {
    const change: Partial<ContentState> = {};
    for (const field of FIELDS_OF[source]) {
      if (field in state) Object.assign(change, { [field]: state[field] });
    }
    setNotice((previous) =>
      previous !== null && previous.contentId === state.contentId
        ? { ...previous, state: { ...previous.state, ...change } }
        : previous,
    );
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchNotice(contentId, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        if (result.status !== "ok") {
          setPhase(result.status);
          return;
        }
        setNotice(result.value);
        setPhase("ready");
        markOpened(contentId).then(
          (state) => {
            if (state.status === "ok" && !controller.signal.aborted) {
              applyState("opened", state.value);
            }
          },
          () => undefined,
        );
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setPhase("failed");
      },
    );
    return () => controller.abort();
  }, [contentId, applyState]);

  async function change(
    action: StateAction,
    operation: StateOperation,
    call: () => ReturnType<typeof setRead>,
  ) {
    setPending((previous) => ({ ...previous, [action]: true }));
    let result: Awaited<ReturnType<typeof setRead>>;
    try {
      result = await call();
    } catch {
      result = { status: "failed" };
    }
    setPending((previous) => ({ ...previous, [action]: false }));
    if (result.status === "ok") {
      applyState(action, result.value);
      setNotices((previous) => previous.filter((n) => n.id !== action));
    } else if (result.status !== "unauthorized") {
      setNotices((previous) => [
        ...previous.filter((n) => n.id !== action),
        { id: action, kind: "error", text: stateFailedMessage(operation) },
      ]);
    }
  }

  const buttonClass =
    "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-hud-line disabled:opacity-50";
  const askButton =
    notice === null ? null : (
      <button
        type="button"
        aria-label="AI に質問"
        onClick={() => {
          setChatTarget({ kind: "page", contentId: notice.contentId });
          setChatOpen(true);
        }}
        className={`${buttonClass} shrink-0 text-hud-text`}
      >
        <ChatIcon />
      </button>
    );

  if (phase === "unauthorized") return topBar({ action: null });
  if (phase === "notFound" || phase === "failed") {
    return (
      <>
        {topBar({ action: null })}
        <EmptyState message={NOTICE_MESSAGES["MSG-019"]} />
      </>
    );
  }
  if (notice === null) {
    return (
      <>
        {topBar({ action: null })}
        <WaitMark />
      </>
    );
  }

  const thisYear = thisYearInJapan(new Date());
  const { state } = notice;
  const readLabel = state.isRead ? "未読に戻す" : "読んだ";
  const saveLabel = state.isSaved ? "保存を外す" : "保存";
  const replaced = notice.firstReceivedAt !== notice.receivedAt;

  return (
    <>
      {topBar({ action: askButton })}
      <article className="flex flex-col gap-4 px-4 py-4">
        <header className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            <LevelTag level={notice.level} />
            <SeverityTag severity={notice.severity} />
            <span className="text-hud-muted">
              {NOTICE_SENDER_LABELS[notice.sender]}
            </span>
            <span className="text-hud-muted">
              {formatListDate(notice.firstReceivedAt.slice(0, 10), thisYear)}
              {replaced &&
                `（${formatListDate(notice.receivedAt.slice(0, 10), thisYear)} ${notice.receivedAt.slice(11, 16)} に更新）`}
            </span>
          </div>
          <h2 className="text-lg font-bold leading-snug">{notice.title}</h2>
          <div className="flex gap-3">
            <button
              type="button"
              aria-label={readLabel}
              disabled={pending.read}
              onClick={() =>
                change("read", state.isRead ? "未読に戻す" : "既読に", () =>
                  setRead(notice.contentId, !state.isRead),
                )
              }
              className={`${buttonClass} ${state.isRead ? "text-hud-amber" : "text-hud-text"}`}
            >
              <BookIcon filled={state.isRead} />
            </button>
            <button
              type="button"
              aria-label={saveLabel}
              disabled={pending.saved}
              onClick={() =>
                change("saved", state.isSaved ? "保存を外す" : "保存", () =>
                  setSaved(notice.contentId, !state.isSaved),
                )
              }
              className={`${buttonClass} ${state.isSaved ? "text-hud-amber" : "text-hud-text"}`}
            >
              <BookmarkIcon filled={state.isSaved} />
            </button>
          </div>
        </header>
        <section className="rounded-hud border border-hud-line bg-hud-panel px-4 py-3">
          {notice.bodyMd === "" ? (
            <p className="text-sm text-hud-muted">本文はありません。</p>
          ) : (
            <ReceivedText markdown={notice.bodyMd} />
          )}
        </section>
      </article>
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
