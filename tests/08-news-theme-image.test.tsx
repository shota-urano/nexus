// @vitest-environment jsdom
import { existsSync } from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  articleDetailSchema,
  type ArticleDetail,
  type GalaxyNode,
} from "../src/contracts/news";
import { ArticleGuide } from "../src/ui/kinds/news/article-guide";
import { NewsImage } from "../src/ui/kinds/news/news-image";
import { NewsNodeCard } from "../src/ui/kinds/news/news-node-card";
import {
  DEFAULT_NEWS_IMAGE,
  fallbackImageFor,
  QUESTION_NEWS_IMAGE,
  THEME_NEWS_IMAGES,
} from "../src/ui/kinds/news/theme-image";

// DD-10 TC156、TC157（CR-025）。記事の写真が無いときと読み込めないときの、テーマごとの代わりの絵。

afterEach(() => {
  cleanup();
});

const MONEY_IMAGE = "/img/news/news_money_001.png";
const FUTURE_IMAGE = "/img/news/news_ai_future_001.png";

describe("テーマと記事の代わりの絵の対応（TC156）", () => {
  it("7つのテーマはそれぞれの絵、「問い:」で始まるテーマは全て問いの絵、ほかは既定の絵", () => {
    const themes = [
      "AI の最新情報",
      "AI の未来",
      "AI の上手い使い方",
      "お金",
      "ハーネスの考え方",
      "ブックマーク",
    ];
    const images = themes.map(fallbackImageFor);
    expect(images).toEqual([
      "/img/news/news_ai_latest_001.png",
      FUTURE_IMAGE,
      "/img/news/news_ai_howto_001.png",
      MONEY_IMAGE,
      "/img/news/news_harness_001.png",
      "/img/news/news_bookmark_001.png",
    ]);
    expect(fallbackImageFor("問い:プログラミングハーネスに必要なもの")).toBe(
      QUESTION_NEWS_IMAGE,
    );
    expect(fallbackImageFor("問い:別の問い")).toBe(QUESTION_NEWS_IMAGE);
    expect(fallbackImageFor("問い:")).toBe(QUESTION_NEWS_IMAGE);
    expect(fallbackImageFor("経済")).toBe(DEFAULT_NEWS_IMAGE);
    expect(fallbackImageFor("")).toBe(DEFAULT_NEWS_IMAGE);
    expect(fallbackImageFor(" お金 ")).toBe(MONEY_IMAGE);
    // 8枚は全て別の絵。
    const all = [...images, QUESTION_NEWS_IMAGE, DEFAULT_NEWS_IMAGE];
    expect(new Set(all).size).toBe(8);
  });

  it("8枚の絵のファイルとプロンプトが public/img/news/ にある", () => {
    const all = [
      ...Object.values(THEME_NEWS_IMAGES),
      QUESTION_NEWS_IMAGE,
      DEFAULT_NEWS_IMAGE,
    ];
    for (const image of all) {
      const file = path.join(process.cwd(), "public", image);
      expect(existsSync(file), file).toBe(true);
      expect(existsSync(file.replace(/\.png$/, ".prompt.md")), file).toBe(true);
    }
  });
});

const NODE_WITH_IMAGE: GalaxyNode = {
  contentId: 1,
  title: "お金の記事",
  theme: "お金",
  imageUrl: "https://example.com/money.png",
  targetDate: "2026-11-28",
  isNew: true,
  isRead: false,
};

const NODE_WITHOUT_IMAGE: GalaxyNode = {
  contentId: 2,
  title: "AI の未来の記事",
  theme: "AI の未来",
  imageUrl: null,
  targetDate: "2026-11-28",
  isNew: true,
  isRead: false,
};

function article(node: GalaxyNode): ArticleDetail {
  return articleDetailSchema.parse({
    contentId: node.contentId,
    title: node.title,
    theme: node.theme,
    guideMd: "案内",
    sourceUrl: "https://example.com/article",
    imageUrl: node.imageUrl,
    targetDate: node.targetDate,
    receivedAt: "2026-11-28T05:30:00.000+09:00",
    state: {
      contentId: node.contentId,
      isNew: true,
      isRead: false,
      isSaved: false,
    },
    related: [
      {
        node: node.imageUrl === null ? NODE_WITH_IMAGE : NODE_WITHOUT_IMAGE,
        relationType: "related_topic",
        reason: "同じ話題",
        direction: "from",
      },
    ],
  });
}

function srcOf(element: Element | null): string | null {
  return element?.getAttribute("src") ?? null;
}

describe("記事の画像と代わりの絵（TC157）", () => {
  it("URL があればその画像、無ければテーマの絵、読み込みに失敗したらテーマの絵に替える", () => {
    const { container, rerender } = render(
      <NewsImage imageUrl="https://example.com/money.png" theme="お金" />,
    );
    const img = container.querySelector("img");
    expect(srcOf(img)).toBe("https://example.com/money.png");
    expect(img?.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(img?.getAttribute("alt")).toBe("");
    fireEvent.error(img as HTMLImageElement);
    expect(srcOf(container.querySelector("img"))).toBe(MONEY_IMAGE);
    // URL が替わったら、新しい URL をもう一度読む。
    rerender(
      <NewsImage imageUrl="https://example.com/other.png" theme="お金" />,
    );
    expect(srcOf(container.querySelector("img"))).toBe(
      "https://example.com/other.png",
    );
    rerender(<NewsImage imageUrl={null} theme="AI の未来" />);
    expect(srcOf(container.querySelector("img"))).toBe(FUTURE_IMAGE);
  });

  it("記事のノードは、画像の無い記事にテーマの絵を出し、読み込めない画像もテーマの絵に替える", () => {
    render(
      <>
        <NewsNodeCard
          node={NODE_WITH_IMAGE}
          isCenter
          date="2026-11-28"
          thisYear={2026}
        />
        <NewsNodeCard
          node={NODE_WITHOUT_IMAGE}
          isCenter={false}
          date="2026-11-28"
          thisYear={2026}
        />
      </>,
    );
    const [withImage, withoutImage] = screen.getAllByTestId("news-node");
    expect(srcOf(withImage.querySelector("img"))).toBe(
      "https://example.com/money.png",
    );
    expect(srcOf(withoutImage.querySelector("img"))).toBe(FUTURE_IMAGE);
    fireEvent.error(withImage.querySelector("img") as HTMLImageElement);
    expect(srcOf(withImage.querySelector("img"))).toBe(MONEY_IMAGE);
  });

  it("記事の案内は、画像の無い記事でも画像の場所に代わりの絵を出し、関係のある記事の行も同じ", () => {
    const { container } = render(
      <ArticleGuide
        article={article(NODE_WITHOUT_IMAGE)}
        thisYear={2026}
        actions={null}
        onSelectRelated={() => {}}
      />,
    );
    const images = container.querySelectorAll("img");
    // 先頭が記事の画像、次が関係のある記事の行の画像。
    expect(srcOf(images[0])).toBe(FUTURE_IMAGE);
    expect(srcOf(images[1])).toBe("https://example.com/money.png");
    fireEvent.error(images[1]);
    expect(srcOf(container.querySelectorAll("img")[1])).toBe(MONEY_IMAGE);
  });

  it("記事の案内は、画像の URL があればその画像を出し、読み込めなければテーマの絵に替える", () => {
    const { container } = render(
      <ArticleGuide
        article={article(NODE_WITH_IMAGE)}
        thisYear={2026}
        actions={null}
        onSelectRelated={() => {}}
      />,
    );
    const images = container.querySelectorAll("img");
    expect(srcOf(images[0])).toBe("https://example.com/money.png");
    expect(srcOf(images[1])).toBe(FUTURE_IMAGE);
    fireEvent.error(images[0]);
    expect(srcOf(container.querySelectorAll("img")[0])).toBe(MONEY_IMAGE);
  });
});
