"use client";

import { useState } from "react";
import { designFailedMessage } from "./messages";
import {
  plainPrompt,
  PROMPT_EXAMPLES,
  PROMPT_KIND_LABELS,
  PROMPT_KINDS,
  PROMPT_SOURCE_LABELS,
  type PromptExample,
  type PromptKind,
  type PromptPart,
  type PromptSource,
  splitPrompt,
} from "./prompt-catalog";

// 頼み方（SCR-021 の4つ目のタブ。2026-12-28 本人の承諾）。
// 「この文を入力するとこれができる」と「応用するときに残す言葉」を見て、文をすぐコピーするための画面。
// 中身は `prompt-catalog.ts` に持ち、API は呼ばない。

const IMAGE_DIR = "/img/designs";

const keepClass =
  "font-bold underline decoration-hud-amber decoration-2 underline-offset-4";
const swapClass =
  "rounded border border-dashed border-hud-muted box-decoration-clone px-1";

export function PromptsTab() {
  const [kind, setKind] = useState<PromptKind | null>(null);
  const shown =
    kind === null
      ? PROMPT_EXAMPLES
      : PROMPT_EXAMPLES.filter((example) => example.kind === kind);
  const chip = (value: PromptKind | null, label: string, count: number) => (
    <button
      key={label}
      type="button"
      aria-pressed={kind === value}
      onClick={() => setKind(value)}
      className={`inline-flex min-h-11 items-center gap-1 rounded-full border px-3 text-sm ${
        kind === value
          ? "border-hud-amber bg-hud-amber/20 font-bold text-hud-amber"
          : "border-hud-line"
      }`}
    >
      {label} <span className="text-xs text-hud-muted">{count}</span>
    </button>
  );
  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="種類" className="flex flex-wrap gap-2">
        {chip(null, "すべて", PROMPT_EXAMPLES.length)}
        {PROMPT_KINDS.map((value) =>
          chip(
            value,
            PROMPT_KIND_LABELS[value],
            PROMPT_EXAMPLES.filter((example) => example.kind === value).length,
          ),
        )}
      </div>
      <p
        data-testid="design-prompt-legend"
        className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-hud-muted"
      >
        <span>
          <strong className={`${keepClass} text-hud-text`}>下線の太字</strong>
          ＝残す言葉
        </span>
        <span>
          <span className={`${swapClass} text-hud-text`}>点線の枠</span>
          ＝好きに入れ替える所
        </span>
      </p>
      {shown.map((example) => (
        <PromptCard key={example.key} example={example} />
      ))}
    </div>
  );
}

function PromptCard({ example }: { example: PromptExample }) {
  const nameId = `prompt-${example.key}-name`;
  return (
    <article
      data-testid="design-prompt"
      aria-labelledby={nameId}
      className="flex flex-col gap-4 rounded-hud border border-hud-line bg-hud-panel p-3 lg:grid lg:grid-cols-[2fr_3fr] lg:gap-x-6 lg:p-4"
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={nameId} className="text-base font-bold">
            {example.name}
          </h2>
          <p className="text-sm text-hud-muted">呼び方: {example.calledAs}</p>
        </div>
        <div
          className={`grid gap-2 lg:grid-cols-1 ${
            example.images.length > 1 ? "grid-cols-2" : "grid-cols-1"
          }`}
        >
          {example.images.map((file, index) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={file}
              src={`${IMAGE_DIR}/${file}`}
              alt={`${example.name}（${index + 1}枚目）`}
              loading="lazy"
              decoding="async"
              className="h-auto w-full rounded-hud border border-hud-line bg-hud-field [aspect-ratio:auto_16/10]"
            />
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <PromptText
          title="頼み方"
          source={example.source}
          parts={splitPrompt(example.prompt)}
          copyText={plainPrompt(example.prompt)}
          copyLabel={`${example.name}の頼み方`}
        />
        <div className="grid gap-4 text-sm leading-relaxed sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <h3 className="font-bold">残す言葉と、その役目</h3>
            <ul className="flex list-disc flex-col gap-1 pl-5">
              {example.keep.map(({ word, role }) => (
                <li key={word}>
                  <strong>{word}</strong>: {role}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="font-bold">応用</h3>
            <ul className="flex list-disc flex-col gap-1 pl-5">
              {example.variations.map((variation) => (
                <li key={variation}>{variation}</li>
              ))}
            </ul>
          </div>
        </div>
        {example.fullText !== undefined && (
          <details className="rounded-hud border border-hud-line px-3 text-sm">
            <summary className="min-h-11 cursor-pointer py-3">
              {example.fullText.title}
            </summary>
            <div className="flex flex-col gap-2 pb-3">
              <PromptText
                title="全文"
                source="used"
                parts={[{ type: "plain", text: example.fullText.text }]}
                copyText={example.fullText.text}
                copyLabel={`${example.name}の全文`}
              />
              <p className="leading-relaxed text-hud-muted">
                {example.fullText.note}
              </p>
            </div>
          </details>
        )}
      </div>
    </article>
  );
}

function PromptText({
  title,
  source,
  parts,
  copyText,
  copyLabel,
}: {
  title: string;
  source: PromptSource;
  parts: readonly PromptPart[];
  copyText: string;
  copyLabel: string;
}) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(copyText);
      setResult("copied");
    } catch {
      setResult("failed");
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="text-sm font-bold">{title}</h3>
          <span
            className={`rounded-full border px-2 text-xs ${
              source === "used"
                ? "border-hud-amber text-hud-amber"
                : "border-hud-line text-hud-muted"
            }`}
          >
            {PROMPT_SOURCE_LABELS[source]}
          </span>
        </div>
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={`${copyLabel}をコピー`}
          className="inline-flex min-h-11 min-w-32 shrink-0 items-center justify-center rounded-hud border border-hud-amber bg-hud-amber/20 px-3 text-sm font-bold"
        >
          {result === "copied" ? "コピーしました" : "コピー"}
        </button>
      </div>
      <p role="status" className="text-sm text-hud-warn empty:hidden">
        {result === "failed" ? designFailedMessage("コピー") : ""}
      </p>
      <p
        data-testid="design-prompt-text"
        className="whitespace-pre-wrap break-words rounded-lg border border-hud-line bg-hud-field px-3 py-3 text-base leading-loose"
      >
        {parts.map((part, index) =>
          part.type === "keep" ? (
            <strong key={index} className={keepClass}>
              {part.text}
            </strong>
          ) : part.type === "swap" ? (
            <span key={index} className={swapClass}>
              {part.text}
            </span>
          ) : (
            part.text
          ),
        )}
      </p>
    </div>
  );
}
