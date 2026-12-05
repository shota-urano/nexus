// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ReceivedText } from "../src/ui/received-text";

// 教材の大事な文（`**文**`）を太字に、重要単語（`==語==`）をオレンジ色で見せる（本人の要望 2026-12-05）。
// 届いた文の表示（ReceivedText）は Essence 以外の画面も使うため、ほかの書式を変えないことも確かめる。

afterEach(cleanup);

function marks(container: HTMLElement): string[] {
  return [...container.querySelectorAll("mark")].map(
    (m) => m.textContent ?? "",
  );
}

describe("重要単語と大事な文の表示", () => {
  it("**文** は太字（strong、font-bold）になる", () => {
    const { container } = render(
      <ReceivedText markdown={"人は**自分の考えに合う情報を集めやすい**。"} />,
    );
    const strong = container.querySelector("strong");
    expect(strong?.textContent).toBe("自分の考えに合う情報を集めやすい");
    expect(strong?.className).toContain("font-bold");
    // 白の本文と見分けるため、下の 40% に黄色寄りの帯を引く（重要単語のオレンジとは別の色）。
    expect(strong?.className).toContain(
      "bg-[linear-gradient(transparent_60%,var(--color-strong-band)_60%)]",
    );
    expect(strong?.className).not.toContain("text-key-term");
  });

  it("==語== は重要単語の色の mark になり、== は残らない", () => {
    const { container } = render(
      <ReceivedText
        markdown={"これを==確証バイアス==と呼ぶ。==損失回避==もある。"}
      />,
    );
    expect(marks(container)).toEqual(["確証バイアス", "損失回避"]);
    const mark = container.querySelector("mark");
    expect(mark?.className).toContain("text-key-term");
    expect(mark?.className).toContain("bg-transparent");
    expect(container.textContent).toBe(
      "これを確証バイアスと呼ぶ。損失回避もある。",
    );
  });

  it("見出し、箇条書き、太字、表の中の ==語== も変える", () => {
    const { container } = render(
      <ReceivedText
        markdown={
          "## ==確証バイアス==とは\n\n- ==アンカリング==\n\n**大事: ==損失回避==**\n\n| 語 |\n| --- |\n| ==現状維持== |"
        }
      />,
    );
    expect(marks(container)).toEqual([
      "確証バイアス",
      "アンカリング",
      "損失回避",
      "現状維持",
    ]);
    expect(container.querySelector("strong mark")?.textContent).toBe(
      "損失回避",
    );
  });

  it("コードブロック、行内のコード、URL、リンクの中の == は変えない", () => {
    const { container } = render(
      <ReceivedText
        markdown={
          "```\na ==b== c\n```\n\n`x ==y== z`\n\nhttps://example.com/?q==a==b\n\n[==リンク==](https://example.com/)"
        }
      />,
    );
    expect(marks(container)).toEqual([]);
    expect(container.textContent).toContain("a ==b== c");
    expect(container.textContent).toContain("x ==y== z");
    expect(container.querySelector("a")?.getAttribute("href")).toBe(
      "https://example.com/?q==a==b",
    );
  });

  it("閉じていない ==、空白で始まる ==、a == b のような式は変えない", () => {
    const { container } = render(
      <ReceivedText
        markdown={"a == b と ==閉じない\n\n== 空白 == と ====。"}
      />,
    );
    expect(marks(container)).toEqual([]);
    expect(container.textContent).toContain("a == b と ==閉じない");
  });

  it("mark の中にも HTML は要素にしない", () => {
    const { container } = render(
      <ReceivedText markdown={"==<script>x</script>語=="} />,
    );
    expect(container.querySelector("script")).toBeNull();
  });
});
