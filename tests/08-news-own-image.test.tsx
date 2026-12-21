// @vitest-environment jsdom
import { existsSync } from "node:fs";
import path from "node:path";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { checkNewsItem } from "../src/server/kinds/news/ingest";
import { NewsImage } from "../src/ui/kinds/news/news-image";
import { newsImageSrc } from "../src/ui/kinds/news/own-image";

// X のブックマーク由来の記事の絵。brain-harness（bin/inbox-image.py の BOOKMARK_IMAGE_PATH）は、
// NEXUS の受け口のアドレスを頭にしたこの URL を imageUrl に必ず付けて送る。

afterEach(() => {
  cleanup();
});

const BOOKMARK_IMAGE_URL =
  "http://127.0.0.1:48400/img/news/news_x_bookmark_001.svg";

describe("X のブックマーク由来の記事の絵", () => {
  it("絵は public/img/news/ にある", () => {
    expect(
      existsSync(
        path.join(process.cwd(), "public/img/news/news_x_bookmark_001.svg"),
      ),
    ).toBe(true);
  });

  it("受け取りの画像の URL の形の確かめを通る", () => {
    const result = checkNewsItem({
      slug: "0123456789ab",
      kind: "read",
      title: "[BM] [AI の最新情報] 見出し",
      bodyMd: "### 要点\n本文",
      url: "https://x.com/someone/status/1",
      theme: "AI の最新情報",
      imageUrl: BOOKMARK_IMAGE_URL,
    });
    expect(result.ok).toBe(true);
  });

  it("ループバックのアドレスで /img/news/ を指す URL は同じオリジンの道にする", () => {
    expect(newsImageSrc(BOOKMARK_IMAGE_URL)).toBe(
      "/img/news/news_x_bookmark_001.svg",
    );
    expect(
      newsImageSrc("http://localhost:3000/img/news/news_x_bookmark_001.svg"),
    ).toBe("/img/news/news_x_bookmark_001.svg");
  });

  it("ほかの URL はそのまま", () => {
    for (const url of [
      "https://example.com/img/news/a.png",
      "https://example.com/og.png",
      "http://127.0.0.1:48400/api/inbox/batches",
      "http://127.0.0.1:48400/img/news/a.svg?x=1",
      "http://127.0.0.1:48400/img/news/a.svg#x",
      "http://127.0.0.1:48400/img/news/..%2f..%2fapi/inbox/batches",
      "http://127.0.0.1:48400/img/news/sub/a.svg",
      "http://127.0.0.1:48400/img/news/a.html",
      "not a url",
    ]) {
      expect(newsImageSrc(url)).toBe(url);
    }
  });

  it("記事の画像の部品は、絵を同じオリジンの道から読む", () => {
    const { container } = render(
      <NewsImage imageUrl={BOOKMARK_IMAGE_URL} theme="AI の最新情報" />,
    );
    const img = container.querySelector("img");
    expect(img?.getAttribute("src")).toBe("/img/news/news_x_bookmark_001.svg");
    expect(img?.getAttribute("data-news-image")).toBe("article");
  });
});
