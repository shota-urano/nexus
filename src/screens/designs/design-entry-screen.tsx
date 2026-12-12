"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { designScreenshotPath, fetchDesignEntry } from "../../client/designs";
import {
  DESIGN_ENTRY_SOURCE_LABELS,
  DESIGN_LINK_KIND_LABELS,
  type DesignEntryDetail,
} from "../../contracts/designs";
import { EmptyState } from "../../ui/empty-state";
import { WaitMark } from "../notices/notices-screen";
import { hostOf } from "./designs-screen";
import { DESIGN_MESSAGES } from "./messages";

// SCR-022 デザインの詳細（DD-01 M48。BD-03 SCR-022、BD-02 FN-069。CR-044）。
// 大きなスクリーンショット（O01）、題名（O02）、場所の名前（O03。押すと別のタブで開く。A02）、
// 種類と出どころ（O04）、テイスト（O05。押すとそのテイストで絞った Designs へ。A04）、
// 特徴（O06）、パーツ（O07）、本人のリンクの一言のメモ（O08）を出す。一覧へ戻る（A03）は上の帯に置く。

type State =
  | { phase: "loading" }
  | { phase: "ready"; entry: DesignEntryDetail }
  | { phase: "failed" }
  | { phase: "unauthorized" };

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export function DesignEntryScreen({ entryId }: { entryId: number }) {
  const [state, setState] = useState<State>({ phase: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    fetchDesignEntry(entryId, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        if (result.status === "ok") {
          setState({ phase: "ready", entry: result.value });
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
  }, [entryId]);

  if (state.phase === "unauthorized") return null;
  if (state.phase === "loading") return <WaitMark />;
  if (state.phase === "failed") {
    return <EmptyState message={DESIGN_MESSAGES["MSG-019"]} />;
  }
  const { entry } = state;
  return (
    <article className="mx-auto flex max-w-[720px] flex-col gap-4 px-4 pb-28">
      {entry.hasScreenshot && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={designScreenshotPath(entry)}
          alt={`${entry.title} のスクリーンショット`}
          className="w-full rounded-hud border border-hud-line"
        />
      )}
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-bold leading-snug">{entry.title}</h2>
        <a
          href={entry.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center self-start break-all text-sm text-hud-amber underline"
        >
          {hostOf(entry.url)}
        </a>
      </div>
      <p className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-full border border-hud-line px-2 py-0.5">
          {DESIGN_LINK_KIND_LABELS[entry.kind]}
        </span>
        <span
          className={`rounded-full border px-2 py-0.5 ${
            entry.source === "nexus"
              ? "border-hud-amber text-hud-amber"
              : "border-hud-line text-hud-muted"
          }`}
        >
          {DESIGN_ENTRY_SOURCE_LABELS[entry.source]}
        </span>
      </p>
      <section aria-label="テイスト" className="flex flex-wrap gap-2">
        {entry.tastes.map((taste) => (
          <Link
            key={taste.key}
            href={`/designs?taste=${encodeURIComponent(taste.key)}`}
            className="inline-flex min-h-11 items-center rounded-full border border-hud-line px-3 text-sm"
          >
            {taste.name}
          </Link>
        ))}
      </section>
      <section className="flex flex-col gap-1">
        <h3 className="text-sm text-hud-muted">特徴</h3>
        <p className="whitespace-pre-wrap break-words leading-relaxed">
          {entry.summary}
        </p>
      </section>
      {entry.parts.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="text-sm text-hud-muted">パーツ</h3>
          <ul className="flex flex-col gap-2">
            {entry.parts.map((part, index) => (
              <li
                // パーツは名前が重なることがあるので、並びの位置で見分ける（並びは変わらない）。
                key={`${index}-${part.name}`}
                className="rounded-hud border border-hud-line bg-hud-panel px-3 py-2"
              >
                <span className="font-bold">{part.name}</span>
                {part.note !== undefined && part.note !== "" && (
                  <span className="block text-sm text-hud-muted">
                    {part.note}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {entry.note !== null && entry.note !== "" && (
        <section className="flex flex-col gap-1">
          <h3 className="text-sm text-hud-muted">あなたのメモ</h3>
          <p className="whitespace-pre-wrap break-words">{entry.note}</p>
        </section>
      )}
    </article>
  );
}
