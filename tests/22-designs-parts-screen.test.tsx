// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import DesignsRoute from "../src/app/(screens)/designs/page";
import type { DesignPartCatalog } from "../src/contracts/designs";
import { DesignsScreen } from "../src/screens/designs/designs-screen";
import { DESIGN_MESSAGES } from "../src/screens/designs/messages";
import { MESSAGES } from "../src/server/shared/messages";

// 22-designs の実装単位8: Designs の「パーツ図鑑」（SCR-021-O10〜O13、A09〜A12。CR-045）。
// 受け入れ基準は DD-10 TC224。

const UPDATED = "2026-12-12T10:00:00.000+09:00";

const CATALOG: DesignPartCatalog = {
  items: [
    {
      partKey: "header",
      nameJa: "ヘッダー",
      nameEn: "header",
      description: "ページのいちばん上の帯。",
      group: "section",
      order: 0,
      updatedAt: UPDATED,
      examples: [
        {
          position: 1,
          entryKey: "studio-a",
          entryId: 12,
          title: "Studio A",
          url: "https://www.studio-a.example/",
        },
        {
          position: 2,
          entryKey: "studio-b",
          entryId: null,
          title: "Studio B",
          url: "https://studio-b.example/x",
        },
      ],
    },
    {
      partKey: "button",
      nameJa: "ボタン",
      nameEn: "button",
      description: "押せる四角や丸い形。",
      group: "element",
      order: 20,
      updatedAt: UPDATED,
      examples: [
        {
          position: 1,
          entryKey: "studio-c",
          entryId: 30,
          title: "Studio C",
          url: "https://studio-c.example/",
        },
      ],
    },
  ],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function stub(respond: (url: string) => Response) {
  const fetch = vi.fn(async (input: RequestInfo | URL) =>
    respond(String(input)),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("TC224 Designs のパーツ図鑑（SCR-021。CR-045）", () => {
  it("文言は BD-09 と同じ", () => {
    expect(DESIGN_MESSAGES["MSG-083"]).toBe(MESSAGES["MSG-083"].text);
  });

  it("タブを押すと初めて読み、まとまりごとに名前と英語の名前と説明と実例を出す", async () => {
    const fetch = stub((url) =>
      url === "/api/app/designs/parts"
        ? json(CATALOG)
        : json({ items: [], tastes: [] }),
    );
    render(<DesignsScreen />);
    expect(
      fetch.mock.calls.some(([url]) => url === "/api/app/designs/parts"),
    ).toBe(false);
    fireEvent.click(screen.getByRole("tab", { name: "パーツ図鑑" }));
    const parts = await screen.findAllByTestId("design-part");
    expect(parts).toHaveLength(2);

    // 上の並びに、まとまりごとのパーツの名前があり、押すとそのパーツへ移る。
    const index = screen.getByRole("navigation", { name: "パーツの一覧" });
    expect(within(index).getByText("区画")).toBeTruthy();
    expect(within(index).getByText("部品")).toBeTruthy();
    expect(
      within(index).getByRole("link", { name: "ボタン" }).getAttribute("href"),
    ).toBe("#part-button");
    expect(parts[1]!.id).toBe("part-button");

    const header = within(parts[0]!);
    expect(
      header.getByRole("heading", { name: /^ヘッダー\s*header$/ }),
    ).toBeTruthy();
    expect(header.getByText("header").tagName).toBe("CODE");
    expect(header.getByText("ページのいちばん上の帯。")).toBeTruthy();
    const examples = header.getAllByTestId("design-part-example");
    expect(examples).toHaveLength(2);
    // 解析結果がある実例はデザインの詳細へ、無い実例は元のサイトを別のタブで開く。
    const first = within(examples[0]!).getByRole("link");
    expect(first.getAttribute("href")).toBe("/designs/entries/12");
    expect(first.getAttribute("target")).toBeNull();
    expect(within(examples[0]!).getByText("studio-a.example")).toBeTruthy();
    const second = within(examples[1]!).getByRole("link");
    expect(second.getAttribute("href")).toBe("https://studio-b.example/x");
    expect(second.getAttribute("target")).toBe("_blank");
    expect(second.getAttribute("rel")).toBe("noopener noreferrer");
    const image = examples[0]!.querySelector("img");
    expect(image?.getAttribute("src")).toBe(
      `/api/app/designs/parts/header/examples/1/image?v=${encodeURIComponent(UPDATED)}`,
    );
    expect(image?.getAttribute("alt")).toBe("ヘッダーの実例（Studio A）");
    expect(image?.getAttribute("loading")).toBe("lazy");

    expect(
      within(screen.getByRole("region", { name: "部品" })).getByText("button")
        .tagName,
    ).toBe("CODE");
  });

  it("0件は MSG-083、読めないは MSG-019", async () => {
    stub(() => json({ items: [] }));
    render(<DesignsScreen initialTab="parts" />);
    expect(await screen.findByText(DESIGN_MESSAGES["MSG-083"])).toBeTruthy();
    cleanup();
    stub(() => json({}, 500));
    render(<DesignsScreen initialTab="parts" />);
    expect(await screen.findByText(DESIGN_MESSAGES["MSG-019"])).toBeTruthy();
  });

  it("道の tab=parts で開くとパーツ図鑑を開く（共有の URL があれば入れたリンク）", async () => {
    stub((url) =>
      url === "/api/app/designs/parts" ? json(CATALOG) : json({ items: [] }),
    );
    render(
      await DesignsRoute({ searchParams: Promise.resolve({ tab: "parts" }) }),
    );
    expect(
      screen
        .getByRole("tab", { name: "パーツ図鑑" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(await screen.findAllByTestId("design-part")).toHaveLength(2);
    cleanup();
    render(
      await DesignsRoute({
        searchParams: Promise.resolve({
          tab: "parts",
          url: "https://a.example/",
        }),
      }),
    );
    expect(
      screen
        .getByRole("tab", { name: "入れたリンク" })
        .getAttribute("aria-selected"),
    ).toBe("true");
  });
});
