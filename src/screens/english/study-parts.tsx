"use client";

// 英語の学習（M04）と Essence の学習（M35）で使う部品（CR-041）。
// - 段の印（SCR-005-O02、SCR-013-O02）は押せるボタンにし、押すとその段へ移る（2026-12-03 本人
//   「① 教材を押すとその画面へ移れるように」）。今の段は塗り、押せない段は薄くする。
// - ボタンと入力の枠はアンバー（Tailwind の設定の hud-amber）にする（2026-12-03 本人「素っ気ないので枠をオレンジに」）。
// - 押す場所は 44 ピクセル四方以上にする（RD-11 NFR-008）。

export type Stage = "material" | "questions" | "grading";

const STAGES: { stage: Stage; label: string }[] = [
  { stage: "material", label: "① 教材" },
  { stage: "questions", label: "② 問題" },
  { stage: "grading", label: "③ 採点" },
];

/** 学習の画面のボタンの見た目（アンバーの枠）。 */
export const STUDY_BUTTON_CLASS =
  "min-h-11 rounded border border-hud-amber px-4 text-hud-text transition-colors hover:bg-hud-amber/15 disabled:opacity-50";

/** 学習の画面の入力の欄の枠（アンバー）。 */
export const STUDY_FIELD_BORDER = "border-hud-amber/70";

export function StageMarks({
  stage,
  onSelect,
  disabled = [],
}: {
  stage: Stage;
  /** 段の印を押したとき */
  onSelect: (stage: Stage) => void;
  /** 押せない段（Essence の採点の段は、完了したことのある教材だけ開ける） */
  disabled?: readonly Stage[];
}) {
  return (
    <ol aria-label="今の段" className="my-3 flex gap-2 text-sm">
      {STAGES.map((item) => {
        const current = item.stage === stage;
        const off = disabled.includes(item.stage);
        return (
          <li key={item.stage} aria-current={current ? "step" : undefined}>
            <button
              type="button"
              disabled={off}
              aria-pressed={current}
              onClick={() => {
                if (!current) onSelect(item.stage);
              }}
              className="min-h-11 rounded-lg border border-hud-amber px-3 text-hud-text transition-colors hover:bg-hud-amber/15 aria-pressed:bg-hud-amber/25 aria-pressed:font-bold aria-pressed:text-hud-amber disabled:border-hud-line disabled:text-hud-muted disabled:hover:bg-transparent"
            >
              {item.label}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
