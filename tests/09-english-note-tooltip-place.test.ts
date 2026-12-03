import { describe, expect, it } from "vitest";
import {
  TOOLTIP_MARGIN,
  placeNoteTooltip,
} from "../src/ui/kinds/english/reading";

// 注の説明の左右の位置（本人 2026-12-03。iPad で右端の語の説明が見切れた）。
// 中央より右の語は説明の右端を語の右端にそろえ、はみ出すときは見える範囲の内側に収める。
describe("注の説明の左右の位置（placeNoteTooltip）", () => {
  const bounds = { boundsLeft: 0, boundsRight: 820 };

  it("中央より左の語は、説明の左端を語の左端にそろえる", () => {
    expect(
      placeNoteTooltip({
        anchorLeft: 100,
        anchorRight: 160,
        tipWidth: 300,
        ...bounds,
      }),
    ).toBe(100);
  });

  it("中央より右の語は、説明の右端を語の右端にそろえる", () => {
    const left = placeNoteTooltip({
      anchorLeft: 640,
      anchorRight: 720,
      tipWidth: 300,
      ...bounds,
    });
    expect(left + 300).toBe(720);
  });

  it("右端の語でそろえてもはみ出すときは、右に余白を残して内側に収める", () => {
    const left = placeNoteTooltip({
      anchorLeft: 790,
      anchorRight: 818,
      tipWidth: 300,
      ...bounds,
    });
    expect(left + 300).toBe(820 - TOOLTIP_MARGIN);
  });

  it("左端の語ではみ出すときは、左に余白を残す", () => {
    expect(
      placeNoteTooltip({
        anchorLeft: 2,
        anchorRight: 40,
        tipWidth: 300,
        ...bounds,
      }),
    ).toBe(TOOLTIP_MARGIN);
  });

  it("中央より右でも、語が説明より狭く画面の左寄りに広がる場合は左の余白を守る", () => {
    // 狭い画面（320px）で中央すぐ右の語に 300px の説明。右端そろえだと左へはみ出す。
    const left = placeNoteTooltip({
      anchorLeft: 150,
      anchorRight: 200,
      tipWidth: 296,
      boundsLeft: 0,
      boundsRight: 320,
    });
    expect(left).toBe(TOOLTIP_MARGIN);
    expect(left + 296).toBeLessThanOrEqual(320 - TOOLTIP_MARGIN);
  });

  it("見える範囲が画面の一部（はみ出しを切る親）でも、その範囲の中央で決めて内側に収める", () => {
    const left = placeNoteTooltip({
      anchorLeft: 500,
      anchorRight: 560,
      tipWidth: 200,
      boundsLeft: 300,
      boundsRight: 600,
    });
    expect(left + 200).toBe(560);
  });
});
