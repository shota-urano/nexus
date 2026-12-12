"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { designPartImagePath, fetchDesignParts } from "../../client/designs";
import {
  DESIGN_PART_GROUP_LABELS,
  DESIGN_PART_GROUPS,
  type DesignPartCatalog,
  type DesignPartCatalogItem,
  type DesignPartExample,
} from "../../contracts/designs";
import { EmptyState } from "../../ui/empty-state";
import { WaitMark } from "../notices/notices-screen";
import { DESIGN_MESSAGES } from "./messages";

// パーツ図鑑（SCR-021-O10〜O13、A09〜A11。FN-071。CR-045）。
// パーツ（ヘッダー、料金表、ボタンなど）ごとに、日本語の名前、AI に指示するときの英語の名前、一言の説明と、
// vogue が棚の実サイトから切り出した実例を並べる。本人が AI に頼むときの言葉を覚えるための画面。
// - 上に、まとまり（区画、部品）ごとのパーツの名前の並び（O10）。押すとそのパーツへ移る（A09）。
// - パーツごとに、名前（O11）、説明（O12）、実例（O13。画像とサイトの名前）を出す。
//   実例を押すと、そのサイトのデザインの詳細（SCR-022）を開く（A10）。解析結果が無ければ元のサイトを別のタブで開く（A11）。

type PartsState =
  | { phase: "loading" }
  | { phase: "ready"; catalog: DesignPartCatalog }
  | { phase: "failed" }
  | { phase: "unauthorized" };

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function PartsTab() {
  const [state, setState] = useState<PartsState>({ phase: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    fetchDesignParts(controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        if (result.status === "ok") {
          setState({ phase: "ready", catalog: result.value });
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

  if (state.phase === "unauthorized") return null;
  if (state.phase === "loading") return <WaitMark />;
  if (state.phase === "failed") {
    return <EmptyState message={DESIGN_MESSAGES["MSG-019"]} />;
  }
  const { items } = state.catalog;
  if (items.length === 0) {
    return <EmptyState message={DESIGN_MESSAGES["MSG-083"]} />;
  }
  const groups = DESIGN_PART_GROUPS.map((group) => ({
    group,
    parts: items.filter((part) => part.group === group),
  })).filter(({ parts }) => parts.length > 0);
  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="パーツの一覧" className="flex flex-col gap-2">
        {groups.map(({ group, parts }) => (
          <div key={group} className="flex flex-wrap items-center gap-2">
            <span className="w-10 shrink-0 text-xs text-hud-muted">
              {DESIGN_PART_GROUP_LABELS[group]}
            </span>
            {parts.map((part) => (
              <a
                key={part.partKey}
                href={`#part-${part.partKey}`}
                className="inline-flex min-h-9 items-center rounded-full border border-hud-line px-3 text-sm"
              >
                {part.nameJa}
              </a>
            ))}
          </div>
        ))}
      </nav>
      {groups.map(({ group, parts }) => (
        <section
          key={group}
          aria-label={DESIGN_PART_GROUP_LABELS[group]}
          className="flex flex-col gap-4"
        >
          <h2 className="border-b border-hud-line pb-1 text-sm font-bold text-hud-muted">
            {DESIGN_PART_GROUP_LABELS[group]}
          </h2>
          {parts.map((part) => (
            <PartCard key={part.partKey} part={part} />
          ))}
        </section>
      ))}
    </div>
  );
}

function PartCard({ part }: { part: DesignPartCatalogItem }) {
  return (
    <article
      id={`part-${part.partKey}`}
      data-testid="design-part"
      aria-labelledby={`part-${part.partKey}-name`}
      className="flex scroll-mt-20 flex-col gap-2 rounded-hud border border-hud-line bg-hud-panel p-3"
    >
      <h3
        id={`part-${part.partKey}-name`}
        className="flex flex-wrap items-baseline gap-x-3 gap-y-1"
      >
        <span className="text-base font-bold">{part.nameJa}</span>
        <code
          lang="en"
          className="rounded-hud border border-hud-amber/60 px-2 font-mono text-sm text-hud-amber"
        >
          {part.nameEn}
        </code>
      </h3>
      <p className="text-sm leading-relaxed">{part.description}</p>
      <ul
        aria-label={`${part.nameJa}の実例`}
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        {part.examples.map((example) => (
          <ExampleCard key={example.position} part={part} example={example} />
        ))}
      </ul>
    </article>
  );
}

function ExampleCard({
  part,
  example,
}: {
  part: DesignPartCatalogItem;
  example: DesignPartExample;
}) {
  const body = (
    <>
      <div className="flex max-h-72 min-h-16 items-center-safe justify-center overflow-hidden border-b border-hud-line bg-hud-field">
        {/* 縮めた画像を端末の鍵で読む。見えるところに来てから読む（BD-03 SCR-021 3.2）。 */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={designPartImagePath(part, example.position)}
          alt={`${part.nameJa}の実例（${example.title}）`}
          loading="lazy"
          decoding="async"
          className="h-auto w-full"
        />
      </div>
      <span className="flex flex-col px-2 py-1">
        <span className="truncate text-sm font-bold">{example.title}</span>
        <span className="truncate text-xs text-hud-muted">
          {hostOf(example.url)}
        </span>
      </span>
    </>
  );
  const className =
    "flex h-full flex-col overflow-hidden rounded-hud border border-hud-line bg-hud-bg";
  return (
    <li data-testid="design-part-example">
      {example.entryId === null ? (
        <a
          href={example.url}
          target="_blank"
          rel="noopener noreferrer"
          className={className}
        >
          {body}
        </a>
      ) : (
        <Link
          href={`/designs/entries/${example.entryId}`}
          className={className}
        >
          {body}
        </Link>
      )}
    </li>
  );
}
