// @vitest-environment jsdom
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import DesignsRoute from "../src/app/(screens)/designs/page";
import { DesignsScreen } from "../src/screens/designs/designs-screen";
import {
  plainPrompt,
  PROMPT_EXAMPLES,
  splitPrompt,
} from "../src/screens/designs/prompt-catalog";

// 22-designs: Designs の「頼み方」（SCR-021 の4つ目のタブ。2026-12-28）。

function stubClipboard(writeText: (text: string) => Promise<void>) {
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
}

const names = () =>
  screen
    .getAllByTestId("design-prompt")
    .map((card) => within(card).getByRole("heading", { level: 2 }).textContent);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("頼み方のデータ", () => {
  it("鍵が重ならず、画像のファイルが全てあり、記号の閉じ忘れが無い", () => {
    const keys = PROMPT_EXAMPLES.map((example) => example.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const example of PROMPT_EXAMPLES) {
      expect(example.images.length).toBeGreaterThan(0);
      for (const file of example.images) {
        expect(
          existsSync(join(process.cwd(), "public/img/designs", file)),
          file,
        ).toBe(true);
      }
      expect(plainPrompt(example.prompt), example.key).not.toMatch(/[*【】]/);
      const types = splitPrompt(example.prompt).map((part) => part.type);
      expect(types).toContain("keep");
      expect(types).toContain("swap");
    }
  });

  it("文を残す言葉と入れ替える所に分ける", () => {
    expect(splitPrompt("*A*【B】と\n*C*。")).toEqual([
      { type: "keep", text: "A" },
      { type: "swap", text: "B" },
      { type: "plain", text: "と\n" },
      { type: "keep", text: "C" },
      { type: "plain", text: "。" },
    ]);
  });
});

describe("Designs の頼み方のタブ", () => {
  it("道の tab=prompts で開くと5件を出し、API を呼ばない", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    render(
      await DesignsRoute({ searchParams: Promise.resolve({ tab: "prompts" }) }),
    );
    expect(
      screen.getByRole("tab", { name: "頼み方" }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(names()).toEqual([
      "箱庭のホーム画面",
      "模型の絵（1枚の画像）",
      "こみちのパン屋",
      "海の中の山",
      "水滴の中の夜の海",
    ]);
    expect(screen.getByTestId("design-prompt-legend").textContent).toBe(
      "下線の太字＝残す言葉点線の枠＝好きに入れ替える所",
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("種類で絞る", () => {
    render(<DesignsScreen initialTab="prompts" />);
    const kinds = within(screen.getByRole("group", { name: "種類" }));
    fireEvent.click(kinds.getByRole("button", { name: /^3D ゲーム/ }));
    expect(names()).toEqual(["こみちのパン屋", "海の中の山"]);
    fireEvent.click(kinds.getByRole("button", { name: /^画像/ }));
    expect(names()).toEqual(["模型の絵（1枚の画像）"]);
    fireEvent.click(kinds.getByRole("button", { name: /^Web アプリ/ }));
    expect(names()).toEqual(["箱庭のホーム画面"]);
    fireEvent.click(kinds.getByRole("button", { name: /^映像/ }));
    expect(names()).toEqual(["水滴の中の夜の海"]);
    fireEvent.click(kinds.getByRole("button", { name: /^すべて/ }));
    expect(names()).toHaveLength(5);
  });

  it("記号を除いた文をコピーし、出どころの印を出す", async () => {
    const writeText = vi.fn(async () => undefined);
    stubClipboard(writeText);
    render(<DesignsScreen initialTab="prompts" />);
    const card = within(screen.getAllByTestId("design-prompt")[0]!);
    expect(card.getByText("あとからまとめた文（未確認）")).toBeTruthy();
    const button = card.getByRole("button", {
      name: "箱庭のホーム画面の頼み方をコピー",
    });
    fireEvent.click(button);
    await waitFor(() => expect(button.textContent).toBe("コピーしました"));
    expect(writeText).toHaveBeenCalledWith(
      [
        "ブラウザで開くホーム画面を作って。",
        "アイソメトリックの、木のミニチュア模型みたいな見た目で。",
        "模型を触ると、ニュース・メモ・よく使うサイトが開く。",
        "つまんで並べ替えられて、夜になると明かりがともる。",
      ].join("\n"),
    );
  });

  it("模型の絵には、短くした文と、折りたたんだ実際の全文を出す", async () => {
    const writeText = vi.fn(async (text: string) => void text);
    stubClipboard(writeText);
    render(<DesignsScreen initialTab="prompts" />);
    const card = within(screen.getAllByTestId("design-prompt")[1]!);
    expect(card.getByText("短くした文（未確認）")).toBeTruthy();
    const details = card
      .getByText("この本棚の絵を、実際に作ったときの全文")
      .closest("details")!;
    expect(details.open).toBe(false);
    expect(within(details).getByText("実際に使った文")).toBeTruthy();
    fireEvent.click(within(details).getByText("コピー"));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0]![0]).toMatch(/^用途：[\s\S]+小さな灯り。$/);
  });

  it("コピーできなければ知らせる", async () => {
    stubClipboard(async () => {
      throw new Error("denied");
    });
    render(<DesignsScreen initialTab="prompts" />);
    const card = within(screen.getAllByTestId("design-prompt")[2]!);
    fireEvent.click(card.getByText("コピー"));
    expect(
      await card.findByText("コピーできませんでした。もう一度押してください。"),
    ).toBeTruthy();
  });
});
