"use client";

import { useEffect, useState } from "react";
import { fetchEssenceSet } from "../../client/essence";
import { markOpened } from "../../client/english";
import type { EssenceSetDetail } from "../../contracts/essence";
import { EmptyState } from "../../ui/empty-state";
import { EssenceStudy } from "./essence-study";
import { ESSENCE_MESSAGES } from "./messages";
import { WaitMark } from "./wait-mark";

// SCR-013 本質の学習の画面（DD-01 M35。BD-03 SCR-013-A01、BD-02 FN-032。CR-026）。
// 画面を開いたら教材を読み、教材の段を出す。出した後に `markOpened` を呼ぶ（英語と同じ）。
// 読み込み中は待つ印、読めなければ MSG-019 を出す。401（MSG-020）は M01 の枠が出すので何も出さない。

type State =
  | { phase: "loading" }
  | { phase: "ready"; set: EssenceSetDetail }
  | { phase: "failed" }
  | { phase: "unauthorized" };

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export function EssenceStudyScreen({ contentId }: { contentId: number }) {
  const [state, setState] = useState<State>({ phase: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    fetchEssenceSet(contentId, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        if (result.status === "ok") {
          setState({ phase: "ready", set: result.value });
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
  }, [contentId]);

  const readyId = state.phase === "ready" ? state.set.contentId : null;
  useEffect(() => {
    if (readyId !== null) void markOpened(readyId);
  }, [readyId]);

  if (state.phase === "unauthorized") return null;
  if (state.phase === "loading") return <WaitMark />;
  if (state.phase === "failed") {
    return <EmptyState message={ESSENCE_MESSAGES["MSG-019"]} />;
  }
  return <EssenceStudy set={state.set} />;
}
