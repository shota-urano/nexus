"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchVocabState } from "../../client/vocab";

// SCR-004 English の一覧の先頭の単語帳の行（DD-01 M42。BD-03 SCR-004-O04、A04。CR-034。V3 の答え）。
// 「単語帳　覚える n・復習 n」を出し、押すと `/english/vocab` を開く。数を読めなくても行は出す。

export function VocabEntry() {
  const [counts, setCounts] = useState<{ learn: number; due: number } | null>(
    null,
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchVocabState(controller.signal).then(
      (result) => {
        if (!controller.signal.aborted && result.status === "ok") {
          setCounts({
            learn: result.value.learn.length,
            due: result.value.due.length,
          });
        }
      },
      () => undefined,
    );
    return () => controller.abort();
  }, []);

  return (
    <Link
      href="/english/vocab"
      data-testid="vocab-entry"
      className="mx-4 my-2 flex min-h-11 items-center justify-between gap-3 rounded-hud border border-hud-amber/60 bg-hud-panel px-4 py-2"
    >
      <span className="font-bold">単語帳</span>
      <span className="flex-1 text-sm text-hud-muted">
        {counts === null
          ? "覚える・復習"
          : `覚える ${counts.learn}・復習 ${counts.due}`}
      </span>
      <span aria-hidden="true" className="text-hud-amber">
        →
      </span>
    </Link>
  );
}
