// @vitest-environment jsdom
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
import DesignEntryRoute from "../src/app/(screens)/designs/entries/[entryId]/page";
import type {
  DesignEntryDetail,
  DesignEntryList,
  DesignLink,
} from "../src/contracts/designs";
import { DesignEntryScreen } from "../src/screens/designs/design-entry-screen";
import { DesignsScreen } from "../src/screens/designs/designs-screen";
import { DESIGN_MESSAGES } from "../src/screens/designs/messages";
import { MESSAGES } from "../src/server/shared/messages";

// 22-designs の実装単位5: Designs の「テイスト別」と「入れたリンク」（SCR-021）、デザインの詳細（SCR-022）。
// CR-044。受け入れ基準は DD-10 TC219、TC220。

const NOIR = { key: "noir-cinema", name: "ノワール・シネマ" };
const SWISS = { key: "swiss-grid", name: "スイスの格子" };

const LIST: DesignEntryList = {
  items: [
    {
      entryId: 3,
      source: "vogue",
      designId: null,
      url: "https://www.studio-b.example/",
      title: "Studio B",
      kind: "gallery",
      tastes: [SWISS],
      hasScreenshot: false,
      receivedAt: "2026-12-11T12:00:00.000+09:00",
      updatedAt: "2026-12-11T12:00:00.000+09:00",
    },
    {
      entryId: 2,
      source: "vogue",
      designId: null,
      url: "https://studio-a.example/",
      title: "Studio A",
      kind: "site",
      tastes: [NOIR],
      hasScreenshot: true,
      receivedAt: "2026-12-11T11:00:00.000+09:00",
      updatedAt: "2026-12-11T11:30:00.000+09:00",
    },
    {
      entryId: 1,
      source: "nexus",
      designId: 5,
      url: "https://mine.example/x",
      title: "Mine",
      kind: "components",
      tastes: [NOIR, SWISS],
      hasScreenshot: true,
      receivedAt: "2026-12-11T10:00:00.000+09:00",
      updatedAt: "2026-12-11T10:00:00.000+09:00",
    },
  ],
  tastes: [
    { ...NOIR, count: 2 },
    { ...SWISS, count: 2 },
  ],
};

const LINKS: DesignLink[] = [
  {
    designId: 5,
    url: "https://mine.example/x",
    note: "",
    kind: "site",
    createdAt: "2026-12-10T09:00:00.000+09:00",
    analyzedAt: "2026-12-11T10:00:00.000+09:00",
    detectedKind: "components",
    resultNote: "部品が多い",
    entryId: 1,
  },
  {
    designId: 4,
    url: "https://pending.example/",
    note: "",
    kind: "gallery",
    createdAt: "2026-12-09T09:00:00.000+09:00",
    analyzedAt: null,
    detectedKind: null,
    resultNote: null,
    entryId: null,
  },
];

const DETAIL: DesignEntryDetail = {
  ...LIST.items[2]!,
  summary: "黒い地に大きな写真を置く",
  parts: [{ name: "ヒーロー", note: "全面の写真" }, { name: "ナビゲーション" }],
  note: "余白の参考",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function stub(respond: (url: string) => Response) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => respond(String(input))),
  );
}

const routes = (url: string): Response =>
  url === "/api/app/designs/entries"
    ? json(LIST)
    : url === "/api/app/designs"
      ? json({ items: LINKS })
      : json({}, 404);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const cards = () => screen.queryAllByTestId("design-entry-card");

describe("TC219 Designs のテイスト別と入れたリンク（SCR-021。CR-044）", () => {
  it("文言は BD-09 と同じ", () => {
    expect(DESIGN_MESSAGES["MSG-081"]).toBe(MESSAGES["MSG-081"].text);
  });

  it("テイスト別が先に開き、テイストで絞り、並びから詳細へ移れる", async () => {
    stub(routes);
    window.history.replaceState(null, "", "/designs");
    render(<DesignsScreen />);
    expect(
      screen
        .getByRole("tab", { name: "テイスト別" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    await screen.findAllByTestId("design-entry-card");
    expect(cards()).toHaveLength(3);
    expect(
      screen
        .getByRole("button", { name: "すべて 3" })
        .getAttribute("aria-pressed"),
    ).toBe("true");

    const mine = within(cards()[2]!);
    expect(mine.getByText("Mine")).toBeTruthy();
    expect(mine.getByText("コンポーネント一覧")).toBeTruthy();
    expect(mine.getByText("あなたのリンク")).toBeTruthy();
    expect(mine.getByRole("link").getAttribute("href")).toBe(
      "/designs/entries/1",
    );
    const image = cards()[1]!.querySelector("img");
    expect(image?.getAttribute("src")).toBe(
      `/api/app/designs/entries/2/screenshot?v=${encodeURIComponent("2026-12-11T11:30:00.000+09:00")}`,
    );
    expect(image?.getAttribute("loading")).toBe("lazy");
    // 画像の無い件は場所の名前を出す。
    expect(within(cards()[0]!).getAllByText("studio-b.example")).toHaveLength(
      2,
    );
    expect(within(cards()[0]!).queryByText("あなたのリンク")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "ノワール・シネマ 2" }));
    expect(
      cards().map((card) =>
        within(card).getByRole("link").getAttribute("href"),
      ),
    ).toEqual(["/designs/entries/2", "/designs/entries/1"]);
    expect(window.location.search).toBe("?taste=noir-cinema");

    fireEvent.click(screen.getByRole("button", { name: "すべて 3" }));
    expect(cards()).toHaveLength(3);
    expect(window.location.search).toBe("");
  });

  it("入れたリンクに種類の印と解析待ち、解析を見るを出す", async () => {
    stub(routes);
    render(<DesignsScreen />);
    fireEvent.click(screen.getByRole("tab", { name: "入れたリンク" }));
    const rows = await screen.findAllByTestId("design-row");
    const analyzed = within(rows[0]!);
    expect(analyzed.getByText("詳細")).toBeTruthy();
    expect(analyzed.getByText("解析済み")).toBeTruthy();
    expect(
      analyzed.getByRole("link", { name: "解析を見る" }).getAttribute("href"),
    ).toBe("/designs/entries/1");
    const pending = within(rows[1]!);
    expect(pending.getByText("一覧")).toBeTruthy();
    expect(pending.getByText("解析待ち")).toBeTruthy();
    expect(pending.queryByRole("link", { name: "解析を見る" })).toBeNull();
    // 種類の選択の名前。
    for (const name of ["詳細", "一覧", "コンポーネント一覧", "その他"]) {
      expect(screen.getByRole("button", { name })).toBeTruthy();
    }

    // タブを戻しても、打ちかけの欄は残る。
    fireEvent.change(screen.getByLabelText("URL"), {
      target: { value: "https://typing.example" },
    });
    fireEvent.click(screen.getByRole("tab", { name: "テイスト別" }));
    fireEvent.click(screen.getByRole("tab", { name: "入れたリンク" }));
    expect((screen.getByLabelText("URL") as HTMLInputElement).value).toBe(
      "https://typing.example",
    );
  });

  it("入れたリンクで消すと、テイスト別からもその解析結果と数が消える（Codex の点検の指摘）", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
        init?.method === "DELETE"
          ? new Response(null, { status: 204 })
          : routes(String(input)),
      ),
    );
    render(<DesignsScreen />);
    await screen.findAllByTestId("design-entry-card");
    fireEvent.click(screen.getByRole("tab", { name: "入れたリンク" }));
    const rows = await screen.findAllByTestId("design-row");
    fireEvent.click(within(rows[0]!).getByRole("button", { name: "消す" }));
    await waitFor(() =>
      expect(screen.getAllByTestId("design-row")).toHaveLength(1),
    );
    fireEvent.click(screen.getByRole("tab", { name: "テイスト別" }));
    expect(cards()).toHaveLength(2);
    expect(screen.getByRole("button", { name: "すべて 2" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "ノワール・シネマ 1" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "スイスの格子 1" })).toBeTruthy();
  });

  it("0件は MSG-081、読めないときは MSG-019", async () => {
    stub(() => json({ items: [], tastes: [] }));
    render(<DesignsScreen />);
    expect(await screen.findByText(DESIGN_MESSAGES["MSG-081"])).toBeTruthy();
    cleanup();
    stub(() => json({ error: { code: "internal" } }, 500));
    render(<DesignsScreen />);
    expect(await screen.findByText(DESIGN_MESSAGES["MSG-019"])).toBeTruthy();
  });

  it("共有の URL 付きは入れたリンク、taste 付きはそのテイストで絞って開く", async () => {
    stub(routes);
    render(
      await DesignsRoute({
        searchParams: Promise.resolve({ url: "https://shared.example/" }),
      }),
    );
    expect(
      screen
        .getByRole("tab", { name: "入れたリンク" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect((screen.getByLabelText("URL") as HTMLInputElement).value).toBe(
      "https://shared.example/",
    );
    cleanup();

    render(
      await DesignsRoute({
        searchParams: Promise.resolve({ taste: "swiss-grid" }),
      }),
    );
    await screen.findAllByTestId("design-entry-card");
    expect(cards()).toHaveLength(2);
    expect(
      screen
        .getByRole("button", { name: "スイスの格子 2" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    cleanup();

    // 一覧に無いテイストは「すべて」にする。
    render(<DesignsScreen initialTaste="unknown" />);
    await screen.findAllByTestId("design-entry-card");
    expect(cards()).toHaveLength(3);
  });
});

describe("TC220 デザインの詳細（SCR-022。CR-044）", () => {
  it("画像、題名、場所、種類と出どころ、テイスト、特徴、パーツ、メモを出す", async () => {
    stub((url) =>
      url === "/api/app/designs/entries/1" ? json(DETAIL) : json({}, 404),
    );
    render(
      await DesignEntryRoute({ params: Promise.resolve({ entryId: "1" }) }),
    );
    expect(await screen.findByText("Mine")).toBeTruthy();
    expect(screen.getByRole("img").getAttribute("src")).toBe(
      `/api/app/designs/entries/1/screenshot?v=${encodeURIComponent(DETAIL.updatedAt)}`,
    );
    const site = screen.getByRole("link", { name: "mine.example" });
    expect(site.getAttribute("href")).toBe("https://mine.example/x");
    expect(site.getAttribute("target")).toBe("_blank");
    expect(screen.getByText("コンポーネント一覧")).toBeTruthy();
    expect(screen.getByText("あなたのリンク")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "ノワール・シネマ" })
        .getAttribute("href"),
    ).toBe("/designs?taste=noir-cinema");
    expect(screen.getByText("黒い地に大きな写真を置く")).toBeTruthy();
    expect(screen.getByText("ヒーロー")).toBeTruthy();
    expect(screen.getByText("全面の写真")).toBeTruthy();
    expect(screen.getByText("ナビゲーション")).toBeTruthy();
    expect(screen.getByText("余白の参考")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /一覧へ/ }).getAttribute("href"),
    ).toBe("/designs");
  });

  it("vogue の件はメモを出さず、読めなければ MSG-019", async () => {
    stub(() =>
      json({
        ...DETAIL,
        source: "vogue",
        designId: null,
        hasScreenshot: false,
        note: null,
      }),
    );
    render(<DesignEntryScreen entryId={1} />);
    expect(await screen.findByText("vogue が集めた")).toBeTruthy();
    expect(screen.queryByText("あなたのメモ")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
    cleanup();

    stub(() => json({ error: { code: "not_found" } }, 404));
    render(<DesignEntryScreen entryId={9} />);
    expect(await screen.findByText(DESIGN_MESSAGES["MSG-019"])).toBeTruthy();
    cleanup();

    render(
      await DesignEntryRoute({ params: Promise.resolve({ entryId: "x" }) }),
    );
    expect(screen.getByText(DESIGN_MESSAGES["MSG-019"])).toBeTruthy();
  });
});
