"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchEssenceSets } from "../../client/essence";
import type { EssenceSetSummary } from "../../contracts/essence";
import { EmptyState } from "../../ui/empty-state";
import { formatListDate } from "../../ui/list-date";
import { ESSENCE_MESSAGES } from "./messages";
import { WaitMark } from "./wait-mark";

// SCR-012 本質の一覧（DD-01 M35。BD-03 SCR-012、BD-02 FN-031。CR-026）。英語の一覧（SCR-004）と同じ形。
// - 画面を開いたら教材を対象日の新しい順に読む（A01）。読み込み中は一覧の場所に待つ印を出す。
// - 0件なら MSG-051、読めなければ MSG-019 を空の状態で出す（3.5）。
// - 401（MSG-020）のときは何も出さない。全面の知らせは M01 の枠が出す。
// - 行には日付（O01）、単元の名前（O02）、「完了」「採点済み」「新着」のタグ（O03）を出す。押すと SCR-013（A02）。
// - 下までスクロールすると続きを読み、一覧に足す（A03）。足せなければ一覧の下に MSG-019 を出す。

type Phase = "loading" | "ready" | "failed" | "unauthorized";

function thisYearInJapan(now: Date): number {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).getUTCFullYear();
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export function EssenceListScreen() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [items, setItems] = useState<EssenceSetSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [moreFailed, setMoreFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    controllerRef.current = controller;
    fetchEssenceSets({ signal: controller.signal }).then(
      (result) => {
        if (controller.signal.aborted) return;
        if (result.status === "ok") {
          setItems(result.value.items);
          setNextCursor(result.value.nextCursor);
          setPhase("ready");
        } else {
          setPhase(result.status);
        }
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setPhase("failed");
      },
    );
    return () => controller.abort();
  }, []);

  const loadMore = useCallback(() => {
    const controller = controllerRef.current;
    if (
      phase !== "ready" ||
      nextCursor === null ||
      controller === null ||
      loadingMoreRef.current
    ) {
      return;
    }
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setMoreFailed(false);
    const finish = () => {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    };
    fetchEssenceSets({ cursor: nextCursor, signal: controller.signal }).then(
      (result) => {
        if (controller.signal.aborted) return;
        finish();
        if (result.status === "ok") {
          setItems((previous) => [...previous, ...result.value.items]);
          setNextCursor(result.value.nextCursor);
        } else if (result.status === "unauthorized") {
          setPhase("unauthorized");
        } else {
          setMoreFailed(true);
        }
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        finish();
        setMoreFailed(true);
      },
    );
  }, [nextCursor, phase]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (
      sentinel === null ||
      nextCursor === null ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) loadMore();
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadMore, nextCursor]);

  if (phase === "unauthorized") return null;
  if (phase === "loading") return <WaitMark />;
  if (phase === "failed") {
    return <EmptyState message={ESSENCE_MESSAGES["MSG-019"]} />;
  }
  if (items.length === 0) {
    return <EmptyState message={ESSENCE_MESSAGES["MSG-051"]} />;
  }

  const thisYear = thisYearInJapan(new Date());
  return (
    <>
      <ul>
        {items.map((item) => (
          <li key={item.contentId}>
            <Link
              href={`/essence/${item.contentId}`}
              className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2"
            >
              <span className="shrink-0 text-sm">
                {formatListDate(item.targetDate, thisYear)}
              </span>
              <span className="min-w-0 flex-1 truncate">{item.unitTitle}</span>
              {item.isCompleted && (
                <span className="shrink-0 rounded-full border px-2 text-xs">
                  完了
                </span>
              )}
              {item.isGraded && (
                <span className="shrink-0 rounded-full border px-2 text-xs">
                  採点済み
                </span>
              )}
              {item.isNew && (
                <span className="shrink-0 rounded-full px-2 text-xs font-semibold">
                  新着
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
      {nextCursor !== null && <div ref={sentinelRef} aria-hidden="true" />}
      {loadingMore && <WaitMark />}
      {moreFailed && (
        <p role="status" className="px-4 py-3 text-center text-sm">
          {ESSENCE_MESSAGES["MSG-019"]}
        </p>
      )}
    </>
  );
}
