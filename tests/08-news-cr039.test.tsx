// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArticleDetail, Galaxy, GalaxyNode } from "../src/contracts/news";
import { NewsGalaxyScreen } from "../src/screens/news/galaxy-screen";
import { stripNewsTitleTag } from "../src/server/kinds/news/title";
import { checkNewsItem } from "../src/server/kinds/news/ingest";
import { ArticleGuide } from "../src/ui/kinds/news/article-guide";
import { splitGuide } from "../src/ui/kinds/news/guide-sections";
import { installReactFlowStubs } from "./fixtures/react-flow";

// CR-039（2026-11-30 本人の要望）: ニュースの見出しのタグ、関係のある記事の既読と未読、元の記事を開く
// アイコン、案内の見出しごとのブロック、図の日付・テーマ・「未読だけ」の絞り込み。

const NOW = new Date("2026-11-30T23:00:00.000Z"); // 日本時間 2026-12-01 08:00
const SOURCE = "https://example.com/news/1";

const GUIDE = `**何があった**
日銀の田村審議委員は会見で答えた。
**一言でいうと**
数か月に一度0.25%ずつ上げる。
例えば、風呂に少しずつ足し湯をするやり方。
**掘るなら**
2ページ目の答え。

[記事を開く](${SOURCE}) ｜ 日本銀行 新着情報`;

function node(overrides: Partial<GalaxyNode> & { contentId: number }) {
  return {
    title: `記事 ${overrides.contentId}`,
    theme: "AI",
    imageUrl: null,
    targetDate: "2026-12-01",
    isNew: true,
    isRead: false,
    ...overrides,
  } satisfies GalaxyNode;
}

function detail(overrides: Partial<ArticleDetail> = {}): ArticleDetail {
  return {
    contentId: 1,
    title: "日銀・田村委員の会見",
    theme: "金融",
    guideMd: GUIDE,
    sourceUrl: SOURCE,
    imageUrl: null,
    targetDate: "2026-12-01",
    receivedAt: "2026-12-01T07:00:00.000+09:00",
    state: {
      contentId: 1,
      isNew: false,
      isRead: false,
      isSaved: false,
      savedAt: null,
    },
    related: [],
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("見出しの先頭のタグ", () => {
  it("先頭の [..] とその後ろの空白を外す。外すと空になるときは外さない", () => {
    expect(
      stripNewsTitleTag(
        "[問い:プログラミングハーネスに必要なもの] Gemini 4 Neon 向けにコンテキストの組み方をどう変えたか",
      ),
    ).toBe("Gemini 4 Neon 向けにコンテキストの組み方をどう変えたか");
    expect(stripNewsTitleTag("[金融] 住宅資金の贈与税非課税")).toBe(
      "住宅資金の贈与税非課税",
    );
    expect(stripNewsTitleTag("見出し [途中] のかっこ")).toBe(
      "見出し [途中] のかっこ",
    );
    expect(stripNewsTitleTag("[だけ]")).toBe("[だけ]");
  });

  it("受け取るときにタグを外した見出しで残す", () => {
    const check = checkNewsItem({
      slug: "0123456789ab",
      kind: "read",
      title: "[金融] 日経平均 1200円余値上がり",
      bodyMd: "本文",
      url: "https://example.com/a",
      theme: "金融",
    });
    expect(check.ok && check.item.title).toBe("日経平均 1200円余値上がり");
  });
});

describe("案内を見出しごとのブロックに分ける", () => {
  it("太字だけの行を見出しにし、中身の1行ずつを段落にし、最後の元の記事の行を外して出どころを返す", () => {
    const guide = splitGuide(GUIDE, SOURCE);
    expect(guide.sourceName).toBe("日本銀行 新着情報");
    expect(guide.sections.map((section) => section.heading)).toEqual([
      "何があった",
      "一言でいうと",
      "掘るなら",
    ]);
    expect(guide.sections[1].bodyMd).toBe(
      "数か月に一度0.25%ずつ上げる。\n\n例えば、風呂に少しずつ足し湯をするやり方。",
    );
    expect(guide.sections[2].bodyMd).toBe("2ページ目の答え。");
  });

  it("最後のリンクが元の記事と違えば外さない。箇条書きと表の行は続けたまま", () => {
    const guide = splitGuide(
      "前置き\n## 要点\n- 一つ目\n- 二つ目\n| a | b |\n|---|---|\n| 1 | 2 |\n[別の記事](https://example.com/other)",
      SOURCE,
    );
    expect(guide.sourceName).toBeNull();
    expect(guide.sections[0]).toEqual({ heading: null, bodyMd: "前置き" });
    expect(guide.sections[1].heading).toBe("要点");
    expect(guide.sections[1].bodyMd).toBe(
      "- 一つ目\n- 二つ目\n| a | b |\n|---|---|\n| 1 | 2 |\n\n[別の記事](https://example.com/other)",
    );
  });
});

// CR-040（2026-12-01 本人の決定）: 見出しごとのブロックを枠で囲まず、見出しと間を空けて出す。
// 12-02 から brain-harness の案内は `###` の見出しで、節の間に空行が入る。
const HASH_GUIDE = `### 要点
日銀は利上げを続ける。

### 内容
田村委員が会見で答えた。
数か月に一度0.25%ずつ上げる。

### 著者の主張
急がない。

### 活かし方
住宅ローンの見直し。

### 問いとの関係
金利の問いに当たる。

[記事を開く](${SOURCE}) ｜ 日本銀行 新着情報`;

const FRAME_CLASSES = [
  "border",
  "rounded-xl",
  "bg-hud-field/40",
  "px-3",
  "py-2",
];

describe("案内の見出しごとのブロックに枠を付けない（CR-040）", () => {
  it("`###` の見出しの案内を見出しごとに分け、空行を中身に残さない", () => {
    const guide = splitGuide(HASH_GUIDE, SOURCE);
    expect(guide.sourceName).toBe("日本銀行 新着情報");
    expect(guide.sections.map((section) => section.heading)).toEqual([
      "要点",
      "内容",
      "著者の主張",
      "活かし方",
      "問いとの関係",
    ]);
    expect(guide.sections[0].bodyMd).toBe("日銀は利上げを続ける。");
    expect(guide.sections[1].bodyMd).toBe(
      "田村委員が会見で答えた。\n\n数か月に一度0.25%ずつ上げる。",
    );
  });

  it.each([
    [
      "`###` の見出しの案内",
      HASH_GUIDE,
      ["要点", "内容", "著者の主張", "活かし方", "問いとの関係"],
    ],
    ["太字の見出しの案内", GUIDE, ["何があった", "一言でいうと", "掘るなら"]],
  ])("%sを、枠の無いブロックと見出しで出す", (_name, guideMd, headings) => {
    render(
      <ArticleGuide
        article={detail({ guideMd })}
        thisYear={2026}
        actions={null}
        onSelectRelated={() => undefined}
      />,
    );
    for (const heading of headings) {
      const block = screen.getByRole("region", { name: heading });
      expect(block.tagName).toBe("SECTION");
      const classes = block.className.split(/\s+/).filter(Boolean);
      for (const frame of FRAME_CLASSES) expect(classes).not.toContain(frame);
      const title = within(block).getByRole("heading");
      expect(title.tagName).toBe("H4");
      expect(title.textContent).toBe(heading);
      expect(title.className).toContain("text-hud-amber");
    }
    expect(document.querySelector('[class*="text-gray-"]')).toBeNull();
  });

  it("見出しの無いブロック（最初の見出しより前の文）も枠を付けない", () => {
    const { container } = render(
      <ArticleGuide
        article={detail({ guideMd: "前置きの文。\n### 要点\n中身。" })}
        thisYear={2026}
        actions={null}
        onSelectRelated={() => undefined}
      />,
    );
    const sections = container.querySelectorAll("article > div > section");
    expect(sections).toHaveLength(2);
    expect(sections[0].querySelector("h4")).toBeNull();
    expect(sections[0].textContent).toBe("前置きの文。");
    for (const section of sections) expect(section.className).toBe("");
  });
});

describe("記事の案内（SCR-003）", () => {
  it("見出しと中身を別の行のブロックで出し、元の記事はアイコンのリンク1つだけ", () => {
    render(
      <ArticleGuide
        article={detail()}
        thisYear={2026}
        actions={null}
        onSelectRelated={() => undefined}
      />,
    );
    const block = screen.getByRole("region", { name: "一言でいうと" });
    expect(within(block).getByRole("heading").textContent).toBe("一言でいうと");
    expect(within(block).getAllByText(/./, { selector: "p" })).toHaveLength(2);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("aria-label")).toBe("元の記事を開く");
    expect(links[0].getAttribute("href")).toBe(SOURCE);
    expect(links[0].textContent).toBe("");
    expect(screen.queryByText("記事を開く")).toBeNull();
    expect(screen.getByText(/日本銀行 新着情報/)).toBeTruthy();
  });

  it("関係のある記事に、既読か未読かを出す", () => {
    render(
      <ArticleGuide
        article={detail({
          related: [
            {
              node: node({ contentId: 2, title: "読んだ記事", isRead: true }),
              relationType: "follow_up",
              reason: "続報",
              direction: "from",
            },
            {
              node: node({ contentId: 3, title: "まだの記事" }),
              relationType: "background",
              reason: "背景",
              direction: "to",
            },
          ],
        })}
        thisYear={2026}
        actions={null}
        onSelectRelated={() => undefined}
      />,
    );
    const list = screen.getByRole("region", { name: "関係のある記事" });
    const [read, unread] = within(list).getAllByRole("button");
    expect(read.getAttribute("data-read")).toBe("true");
    expect(within(read).getByText("既読")).toBeTruthy();
    expect(unread.getAttribute("data-read")).toBe("false");
    expect(within(unread).getByText("未読")).toBeTruthy();
  });
});

// 12-01 の AI 2件（既読1件）、半導体1件。11-28 の AI 1件（未読）。
const DAY: Galaxy = {
  date: "2026-12-01",
  availableDates: ["2026-12-01", "2026-11-28"],
  themes: ["AI", "半導体"],
  nodes: [
    node({ contentId: 1, title: "今日 AI 未読" }),
    node({ contentId: 2, title: "今日 AI 既読", isRead: true }),
    node({ contentId: 3, title: "今日 半導体 未読", theme: "半導体" }),
  ],
  links: [],
};
const ALL: Galaxy = {
  ...DAY,
  nodes: [
    ...DAY.nodes,
    node({ contentId: 4, title: "前 AI 未読", targetDate: "2026-11-28" }),
  ],
};
const PAST: Galaxy = {
  date: "2026-11-28",
  availableDates: DAY.availableDates,
  themes: ["AI"],
  nodes: [
    node({ contentId: 4, title: "前 AI 未読", targetDate: "2026-11-28" }),
  ],
  links: [],
};

let urls: string[];
function stubGalaxy(): void {
  urls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      const body = url.endsWith("date=all")
        ? ALL
        : url.endsWith("date=2026-11-28")
          ? PAST
          : DAY;
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }),
  );
}

function titles(): string[] {
  return screen
    .queryAllByTestId("news-node")
    .map((element) => element.querySelector("p")?.textContent ?? "")
    .sort();
}

function unreadCount(): number {
  const name = screen.getByRole("switch").getAttribute("aria-label") ?? "";
  return Number(name.match(/\d+/)?.[0]);
}

describe("図の日付・テーマ・「未読だけ」（SCR-002）", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    installReactFlowStubs();
    stubGalaxy();
  });

  it("日付、テーマ、「未読だけ」を同じ1行の並びに置き、日付の初めは今日で、選択肢の先頭は「全日」", async () => {
    render(<NewsGalaxyScreen />);
    await screen.findByText("今日 AI 未読");
    expect(urls).toEqual(["/api/app/news/galaxy"]);
    const date = screen.getByRole("combobox", {
      name: "日付",
    }) as HTMLSelectElement;
    expect(date.value).toBe("2026-12-01");
    expect(date.options[0].textContent).toBe("全日");
    const row = date.parentElement as HTMLElement;
    expect(row.contains(screen.getByRole("combobox", { name: "テーマ" }))).toBe(
      true,
    );
    expect(row.contains(screen.getByRole("switch"))).toBe(true);
  });

  it("「全日」を選ぶと date=all で読み、全ての日の記事を出す", async () => {
    render(<NewsGalaxyScreen />);
    await screen.findByText("今日 AI 未読");
    fireEvent.change(screen.getByRole("combobox", { name: "日付" }), {
      target: { value: "all" },
    });
    await screen.findByText("前 AI 未読");
    expect(urls.at(-1)).toBe("/api/app/news/galaxy?date=all");
    expect(titles()).toHaveLength(4);
    expect(unreadCount()).toBe(3);
  });

  it("未読の数と「未読だけ」は、日付とテーマで絞った上に重ねる。日付を替えてもテーマと「未読だけ」は保つ", async () => {
    render(<NewsGalaxyScreen />);
    await screen.findByText("今日 AI 未読");
    expect(unreadCount()).toBe(2);
    fireEvent.change(screen.getByRole("combobox", { name: "テーマ" }), {
      target: { value: "AI" },
    });
    expect(unreadCount()).toBe(1);
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(titles()).toEqual(["今日 AI 未読"]));

    fireEvent.change(screen.getByRole("combobox", { name: "日付" }), {
      target: { value: "all" },
    });
    await waitFor(() =>
      expect(titles()).toEqual(["今日 AI 未読", "前 AI 未読"].sort()),
    );
    expect(
      (screen.getByRole("combobox", { name: "テーマ" }) as HTMLSelectElement)
        .value,
    ).toBe("AI");
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(unreadCount()).toBe(2);
  });
});
