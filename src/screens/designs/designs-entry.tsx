import Link from "next/link";

// SCR-009 Library の上の Designs の行（DD-01 M05。BD-03 SCR-009-A04。CR-043。Q-158 の AI の案）。
// 押すと `/designs` を開く。
export function DesignsEntry() {
  return (
    <Link
      href="/designs"
      data-testid="designs-entry"
      className="mx-4 my-2 flex min-h-11 items-center justify-between gap-3 rounded-hud border border-hud-amber/60 bg-hud-panel px-4 py-2"
    >
      <span className="font-bold">Designs</span>
      <span className="flex-1 text-sm text-hud-muted">デザインのリンク</span>
      <span aria-hidden="true" className="text-hud-amber">
        →
      </span>
    </Link>
  );
}
