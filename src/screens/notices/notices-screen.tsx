"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchNotices } from "../../client/notice";
import type { NoticeSummary } from "../../contracts/notice";
import { EmptyState } from "../../ui/empty-state";
import { formatListDate } from "../../ui/list-date";
import { dateOfDateTime } from "../lists/content-list";
import {
  NOTICE_LEVEL_LABELS,
  NOTICE_MESSAGES,
  NOTICE_SENDER_LABELS,
  NOTICE_SEVERITY_LABELS,
} from "./messages";

// SCR-017 知らせの一覧（DD-01 M40。BD-03 SCR-017、BD-02 FN-050。CR-033）。
// - 開いたら `listNotices` を読む（SCR-017-A01）。届いた日時の新しい順に100件まで（DD-04 3.3）。
// - 行には重さ（要対応は目立たせる）、危険度（あれば。緊急・高は目立つ色。O09）、送り元、見出し、届いた日、
//   未読の印を出す（O01〜O05）。
// - 行を押すと中身 `/notices/{contentId}` へ移る（A02）。
// - 0件なら MSG-060、読めなければ MSG-019 を空の状態で出す。401 のときは何も出さない。

type State =
  | { phase: "loading" }
  | { phase: "ready"; items: NoticeSummary[] }
  | { phase: "failed" }
  | { phase: "unauthorized" };

function thisYearInJapan(now: Date): number {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).getUTCFullYear();
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export function NoticesScreen() {
  const [state, setState] = useState<State>({ phase: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    fetchNotices(controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        if (result.status === "ok") {
          setState({ phase: "ready", items: result.value });
        } else {
          setState({ phase: result.status });
        }
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setState({ phase: "failed" });
      },
    );
    return () => controller.abort();
  }, []);

  if (state.phase === "unauthorized") return null;
  if (state.phase === "loading") return <WaitMark />;
  if (state.phase === "failed") {
    return <EmptyState message={NOTICE_MESSAGES["MSG-019"]} />;
  }
  if (state.items.length === 0) {
    return <EmptyState message={NOTICE_MESSAGES["MSG-060"]} />;
  }
  const thisYear = thisYearInJapan(new Date());
  return (
    <ul>
      {state.items.map((item) => (
        <NoticeRow key={item.contentId} item={item} thisYear={thisYear} />
      ))}
    </ul>
  );
}

// 危険度の印（SCR-017-O09）。緊急は赤の塗り、高は注意の色の枠、中と小は薄い枠。危険度が無ければ出さない。
export function SeverityTag({
  severity,
}: {
  severity: NoticeSummary["severity"];
}) {
  if (severity === null) return null;
  const label = `危険度 ${NOTICE_SEVERITY_LABELS[severity]}`;
  const className =
    severity === "critical"
      ? "bg-[#e5484d] text-white border-[#e5484d] font-bold"
      : severity === "high"
        ? "border-hud-warn text-hud-warn font-bold"
        : "border-hud-line text-hud-muted";
  return (
    <span
      data-testid="severity-tag"
      className={`rounded-full border px-2 text-xs ${className}`}
    >
      {label}
    </span>
  );
}

export function LevelTag({ level }: { level: NoticeSummary["level"] }) {
  return level === "alert" ? (
    <span className="rounded-full border border-hud-warn px-2 text-xs font-bold text-hud-warn">
      {NOTICE_LEVEL_LABELS.alert}
    </span>
  ) : (
    <span className="rounded-full border border-hud-line px-2 text-xs text-hud-muted">
      {NOTICE_LEVEL_LABELS.read}
    </span>
  );
}

function NoticeRow({
  item,
  thisYear,
}: {
  item: NoticeSummary;
  thisYear: number;
}) {
  return (
    <li data-testid="notice-row">
      <Link
        href={`/notices/${item.contentId}`}
        className="flex min-h-11 items-start gap-3 px-4 py-3"
      >
        <span className="flex w-2.5 shrink-0 justify-center pt-2">
          {!item.isRead && (
            <span
              role="img"
              aria-label="未読"
              className="size-2.5 rounded-full bg-amber-400"
            />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <LevelTag level={item.level} />
            <SeverityTag severity={item.severity} />
            <span className="text-hud-muted">
              {NOTICE_SENDER_LABELS[item.sender]}
            </span>
            <span className="text-hud-muted">
              {formatListDate(dateOfDateTime(item.receivedAt), thisYear)}
            </span>
            {item.isNew && (
              <span className="text-xs font-bold text-hud-amber">NEW</span>
            )}
          </span>
          <span className="line-clamp-2">{item.title}</span>
        </span>
      </Link>
    </li>
  );
}

export function WaitMark() {
  return (
    <div role="status" className="flex justify-center px-4 py-6">
      <span className="sr-only">読み込み中</span>
      <span
        aria-hidden="true"
        className="size-6 rounded-full border-2 border-current border-t-transparent motion-safe:animate-spin"
      />
    </div>
  );
}
