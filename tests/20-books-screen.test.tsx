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
import type {
  BookCandidate,
  BooksListDetail,
  BooksMonthSummary,
} from "../src/contracts/books";
import { BOOKS_MESSAGES } from "../src/screens/books/messages";
import { BooksScreen } from "../src/screens/books/books-screen";
import { HomeScreen } from "../src/screens/home/home-screen";
import { kindDisplayOf } from "../src/screens/lists/kinds";
import { MESSAGES } from "../src/server/shared/messages";
import type { HomeWithResearch } from "./fixtures/home";

// 20-books の実装単位2: Books の画面 SCR-019（M44）、ホームの Books の行（M02）、
// 一覧の行の種類の表示（M05）。CR-036。受け入れ基準は DD-10 TC198、TC199。

const MONTHS: BooksMonthSummary[] = [
  { contentId: 12, month: "2026-12", candidateCount: 3, undecidedCount: 2 },
  { contentId: 11, month: "2026-11", candidateCount: 1, undecidedCount: 1 },
];

function candidate(
  id: string,
  overrides: Partial<BookCandidate> = {},
): BookCandidate {
  return {
    id,
    title: `書名 ${id}`,
    author: "著者",
    year: 2011,
    kind: "book",
    reasonMd: `理由 ${id} の本文`,
    score: 82,
    url: `https://example.com/${id}`,
    selection: "undecided",
    selectedAt: null,
    ...overrides,
  };
}

const DECEMBER: BooksListDetail = {
  contentId: 12,
  month: "2026-12",
  receivedAt: "2026-12-01T06:00:00.000+09:00",
  groups: [
    {
      lane: "liberal",
      theme: "行動経済学",
      candidates: [
        candidate("e1"),
        candidate("e2", {
          kind: "paper",
          selection: "read",
          selectedAt: "2026-12-01T07:00:00.000+09:00",
        }),
      ],
    },
    {
      lane: "en",
      theme: "現在形",
      candidates: [candidate("n1", { author: "", url: null, score: null })],
    },
  ],
  state: { contentId: 12, isNew: true, isRead: false, isSaved: false },
};

const NOVEMBER: BooksListDetail = {
  ...DECEMBER,
  contentId: 11,
  month: "2026-11",
  groups: [
    { lane: "liberal", theme: "ゲーム理論", candidates: [candidate("g1")] },
  ],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

let fetchMock: ReturnType<typeof vi.fn>;

function stub(respond: (url: string, init?: RequestInit) => Response) {
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    respond(String(input), init),
  );
  vi.stubGlobal("fetch", fetchMock);
}

const calls = (method: string, url: string) =>
  fetchMock.mock.calls.filter(
    ([input, init]) =>
      String(input) === url &&
      ((init as RequestInit | undefined)?.method ?? "GET") === method,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderBooks(initialListId: number | null = null) {
  render(
    <BooksScreen
      initialListId={initialListId}
      topBar={({ action }) => <header>{action}</header>}
    />,
  );
}

const SELECT_URL = (id: string) =>
  `/api/app/books/12/candidates/${id}/selection`;

describe("TC198 Books の画面（FN-058。SCR-019-I01、I02、O01〜O05、A01〜A06）", () => {
  it("いちばん新しい月をテーマのまとまりごとに出し、理由を広げ、選択を付け替え、月を替える", async () => {
    stub((url, init) => {
      if (url === "/api/app/books") return json({ items: MONTHS });
      if (url === "/api/app/books/12") return json(DECEMBER);
      if (url === "/api/app/books/11") return json(NOVEMBER);
      if (url === "/api/app/contents/12/opened") return json(DECEMBER.state);
      if (url === "/api/app/contents/11/opened") return json(NOVEMBER.state);
      if (url === SELECT_URL("e1") && init?.method === "PUT") {
        const body = JSON.parse(String(init.body)) as { selection: string };
        return json({
          id: "e1",
          selection: body.selection,
          selectedAt:
            body.selection === "undecided"
              ? null
              : "2026-12-01T08:00:00.000+09:00",
        });
      }
      return json({}, 500);
    });
    renderBooks();
    expect(await screen.findByText("未定 2件 / 全 3件")).toBeTruthy();
    const groups = screen.getAllByRole("region");
    expect(groups.map((g) => g.getAttribute("aria-label"))).toEqual([
      "Essence: 行動経済学",
      "English: 現在形",
    ]);
    await waitFor(() =>
      expect(calls("POST", "/api/app/contents/12/opened")).toHaveLength(1),
    );

    // 候補の表示（O03〜O05、A06）。
    const e2 = screen.getByRole("article", { name: "書名 e2" });
    expect(within(e2).getByText("論文")).toBeTruthy();
    expect(within(e2).getByText("著者・2011年・点数 82")).toBeTruthy();
    const n1 = screen.getByRole("article", { name: "書名 n1" });
    expect(within(n1).getByText("2011年")).toBeTruthy();
    expect(within(n1).queryByRole("link", { name: "開く" })).toBeNull();
    expect(
      within(e2).getByRole("link", { name: "開く" }).getAttribute("href"),
    ).toBe("https://example.com/e2");
    fireEvent.click(within(e2).getByText("理由"));
    expect(within(e2).getByText("理由 e2 の本文")).toBeTruthy();
    expect(
      within(e2)
        .getByRole("button", { name: "読む" })
        .getAttribute("aria-pressed"),
    ).toBe("true");

    // 選択を付け、未定に戻す（A04）。
    const e1 = screen.getByRole("article", { name: "書名 e1" });
    fireEvent.click(within(e1).getByRole("button", { name: "読む" }));
    await waitFor(() =>
      expect(
        within(e1)
          .getByRole("button", { name: "読む" })
          .getAttribute("aria-pressed"),
      ).toBe("true"),
    );
    expect(screen.getByText("未定 1件 / 全 3件")).toBeTruthy();
    fireEvent.click(within(e1).getByRole("button", { name: "未定" }));
    await waitFor(() =>
      expect(screen.getByText("未定 2件 / 全 3件")).toBeTruthy(),
    );
    expect(
      calls("PUT", SELECT_URL("e1")).map(([, init]) =>
        JSON.parse(String((init as RequestInit).body)),
      ),
    ).toEqual([{ selection: "read" }, { selection: "undecided" }]);

    // 月を替える（I01、A02）。今年なら「11月」、今年でなければ「2026年11月」。
    fireEvent.click(screen.getByRole("button", { name: /11月$/ }));
    expect(
      await screen.findByRole("region", { name: "Essence: ゲーム理論" }),
    ).toBeTruthy();
  });

  it("選択の 500 は MSG-003（操作「記録」）で、選択は前のまま。続けて押しても1回だけ送る", async () => {
    let release: () => void = () => undefined;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/app/books") return json({ items: MONTHS });
      if (url === "/api/app/books/12") return json(DECEMBER);
      if (url === "/api/app/contents/12/opened") return json(DECEMBER.state);
      if (url === SELECT_URL("e1")) await hold;
      return json({}, 500);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderBooks(12);
    const e1 = await screen.findByRole("article", { name: "書名 e1" });
    const read = within(e1).getByRole("button", { name: "読む" });
    fireEvent.click(read);
    fireEvent.click(read);
    await waitFor(() =>
      expect((read as HTMLButtonElement).disabled).toBe(true),
    );
    release();
    expect(
      await screen.findByText(
        MESSAGES["MSG-003"].text.replace("{操作}", "記録"),
      ),
    ).toBeTruthy();
    expect(calls("PUT", SELECT_URL("e1"))).toHaveLength(1);
    expect(read.getAttribute("aria-pressed")).toBe("false");
  });

  it("月の一覧が0件なら MSG-069、読めなければ MSG-019", async () => {
    stub(() => json({ items: [] }));
    renderBooks();
    expect(await screen.findByText(BOOKS_MESSAGES["MSG-069"])).toBeTruthy();
    cleanup();
    stub(() => json({}, 500));
    renderBooks();
    expect(await screen.findByText(BOOKS_MESSAGES["MSG-019"])).toBeTruthy();
  });

  it("「AI に質問」はその月の一覧の全体を対象に AI チャットを開く", async () => {
    stub((url) => {
      if (url === "/api/app/books") return json({ items: MONTHS });
      if (url === "/api/app/books/12") return json(DECEMBER);
      if (url.startsWith("/api/app/conversations")) {
        return json({ items: [], nextCursor: null });
      }
      return json(DECEMBER.state);
    });
    renderBooks();
    await screen.findByText("未定 2件 / 全 3件");
    fireEvent.click(screen.getByRole("button", { name: "AI に質問" }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([input]) =>
          String(input).startsWith("/api/app/conversations"),
        ),
      ).toBe(true),
    );
  });

  it("Explore の行は「Books」と出し、その月の Books へ移る。画面の MSG はサーバの MSG と同じ", () => {
    const display = kindDisplayOf("books");
    expect(display?.label).toBe("Books");
    expect(display?.href(12)).toBe("/books?list=12");
    for (const [id, text] of Object.entries(BOOKS_MESSAGES)) {
      expect(MESSAGES[id as keyof typeof MESSAGES].text).toBe(text);
    }
  });
});

const HOME: HomeWithResearch & {
  memoFollowupCount: number;
  memoFollowupConversationId: number | null;
  noticeAlertCount: number;
  books: { contentId: number; month: string; undecidedCount: number } | null;
} = {
  newCount: 0,
  unreadCount: 0,
  learning: null,
  ai: { writingCount: 0, hasFailure: false },
  picks: [],
  notices: [],
  research: { unreadCount: 0 },
  memoFollowupCount: 0,
  memoFollowupConversationId: null,
  noticeAlertCount: 0,
  books: { contentId: 12, month: "2026-12", undecidedCount: 3 },
};

describe("TC199 ホームの Books の行（FN-020。SCR-001-O15、A08。Q-139 の答え）", () => {
  it("一覧があれば未定の数を出し（0件でも出す）、Books へ移る。一覧が無ければ出さない", async () => {
    stub(() => json(HOME));
    render(<HomeScreen now={new Date("2026-11-29T00:00:00.000Z")} />);
    const link = await screen.findByRole("link", {
      name: /Books 12月 未定 3件/,
    });
    expect(link.getAttribute("href")).toBe("/books");
    cleanup();
    stub(() => json({ ...HOME, books: { ...HOME.books!, undecidedCount: 0 } }));
    render(<HomeScreen now={new Date("2026-11-29T00:00:00.000Z")} />);
    expect(
      await screen.findByRole("link", { name: /Books 12月 未定 0件/ }),
    ).toBeTruthy();
    cleanup();
    stub(() => json({ ...HOME, books: null }));
    render(<HomeScreen now={new Date("2026-11-29T00:00:00.000Z")} />);
    await screen.findByRole("region", { name: "ホームの数" });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByRole("link", { name: /Books/ })).toBeNull();
  });
});
