// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NoticeDetail, NoticeSummary } from "../src/contracts/notice";
import { HomeScreen } from "../src/screens/home/home-screen";
import { kindDisplayOf } from "../src/screens/lists/kinds";
import { NOTICE_MESSAGES } from "../src/screens/notices/messages";
import { NoticeScreen } from "../src/screens/notices/notice-screen";
import { NoticesScreen } from "../src/screens/notices/notices-screen";
import { MESSAGES } from "../src/server/shared/messages";
import type { HomeWithResearch } from "./fixtures/home";

// 18-notice の実装単位2: 知らせの画面（SCR-017。M40）、ホームの上の知らせの行（SCR-001-O13、A07。M02）、
// 一覧の行の種類の表示（M05）。CR-033。受け入れ基準は DD-10 TC180、TC181。

function summary(overrides: Partial<NoticeSummary> = {}): NoticeSummary {
  return {
    contentId: 5,
    sender: "vuln-watch",
    level: "alert",
    severity: "critical",
    title: "要対応 JPCERT/CC Next.js の注意喚起",
    receivedAt: "2026-11-29T10:00:00.000+09:00",
    isNew: true,
    isRead: false,
    isSaved: false,
    ...overrides,
  };
}

const DETAIL: NoticeDetail = {
  contentId: 5,
  sender: "vuln-watch",
  level: "alert",
  severity: "high",
  title: "要対応 JPCERT/CC Next.js の注意喚起",
  bodyMd: "Next.js の注意喚起です。\n\n一覧に当たったもの: next",
  firstReceivedAt: "2026-11-29T09:00:00.000+09:00",
  receivedAt: "2026-11-29T10:00:00.000+09:00",
  state: { contentId: 5, isNew: true, isRead: false, isSaved: false },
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

describe("TC180 知らせの一覧と中身（FN-050。SCR-017-O01〜O09、A01〜A06）", () => {
  it("一覧は重さ、送り元、見出し、未読の印を出し、行は中身へ移る", async () => {
    stub(() =>
      json({
        items: [
          summary(),
          summary({
            contentId: 6,
            sender: "brain-capture",
            level: "read",
            severity: null,
            title: "書き残しの取り込みの報告",
            isNew: false,
            isRead: true,
          }),
        ],
      }),
    );
    render(<NoticesScreen />);
    const rows = await screen.findAllByTestId("notice-row");
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain("要対応");
    expect(rows[0].textContent).toContain("脆弱性の見張り");
    expect(rows[0].textContent).toContain("NEW");
    expect(rows[0].querySelector('[aria-label="未読"]')).not.toBeNull();
    // 危険度の印（緊急）。危険度の無い知らせには出さない。
    expect(rows[0].textContent).toContain("危険度 緊急");
    expect(rows[1].querySelector('[data-testid="severity-tag"]')).toBeNull();
    expect(rows[1].textContent).toContain("読むだけ");
    expect(rows[1].textContent).toContain("書き残しの取り込み");
    expect(rows[1].querySelector('[aria-label="未読"]')).toBeNull();
    expect(rows[0].querySelector("a")?.getAttribute("href")).toBe("/notices/5");
  });

  it("0件は MSG-060、読めなければ MSG-019", async () => {
    stub(() => json({ items: [] }));
    render(<NoticesScreen />);
    expect(await screen.findByText(NOTICE_MESSAGES["MSG-060"])).toBeTruthy();
    expect(NOTICE_MESSAGES["MSG-060"]).toBe(MESSAGES["MSG-060"].text);
    cleanup();
    stub(() => json({}, 500));
    render(<NoticesScreen />);
    expect(await screen.findByText(NOTICE_MESSAGES["MSG-019"])).toBeTruthy();
  });

  it("中身は本文と更新の日時を出し、開いた印を残し、読んだにできる。AI に質問を開ける", async () => {
    stub((url, init) => {
      if (url === "/api/app/notices/5") return json(DETAIL);
      if (url === "/api/app/contents/5/opened") {
        return json({ ...DETAIL.state, isNew: false });
      }
      if (url === "/api/app/contents/5/read" && init?.method === "PUT") {
        return json({ ...DETAIL.state, isNew: false, isRead: true });
      }
      if (url.startsWith("/api/app/conversations")) {
        return json({ items: [], nextCursor: null });
      }
      return json({}, 500);
    });
    render(
      <NoticeScreen
        contentId={5}
        topBar={({ action }) => <header>{action}</header>}
      />,
    );
    expect(await screen.findByText(DETAIL.title)).toBeTruthy();
    expect(screen.getByText(/一覧に当たったもの/)).toBeTruthy();
    expect(screen.getByTestId("severity-tag").textContent).toBe("危険度 高");
    expect(screen.getByText(/10:00 に更新/)).toBeTruthy();
    await waitFor(() =>
      expect(calls("POST", "/api/app/contents/5/opened")).toHaveLength(1),
    );
    fireEvent.click(screen.getByRole("button", { name: "読んだ" }));
    expect(
      await screen.findByRole("button", { name: "未読に戻す" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "AI に質問" }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([input]) =>
          String(input).startsWith("/api/app/conversations"),
        ),
      ).toBe(true),
    );
  });

  it("無い知らせは MSG-019", async () => {
    stub(() => json({}, 404));
    render(
      <NoticeScreen
        contentId={9}
        topBar={({ action }) => <header>{action}</header>}
      />,
    );
    expect(await screen.findByText(NOTICE_MESSAGES["MSG-019"])).toBeTruthy();
  });

  it("Inbox・Explore・Library の行は「知らせ」と出し、中身へ移る", () => {
    const display = kindDisplayOf("notice");
    expect(display?.label).toBe("知らせ");
    expect(display?.href(5)).toBe("/notices/5");
  });
});

const HOME: HomeWithResearch & {
  memoFollowupCount: number;
  memoFollowupConversationId: number | null;
  noticeAlertCount: number;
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
  noticeAlertCount: 2,
};

describe("TC181 ホームの上の知らせの行（FN-020。SCR-001-O13、A07。案の Q-A1 の答え）", () => {
  it("読んでいない要対応があれば数を出し、知らせの一覧へ移る。無ければ出さない", async () => {
    stub(() => json(HOME));
    render(<HomeScreen now={new Date("2026-11-29T00:00:00.000Z")} />);
    const link = await screen.findByRole("link", {
      name: /要対応の知らせ 2件/,
    });
    expect(link.getAttribute("href")).toBe("/notices");
    cleanup();
    stub(() => json({ ...HOME, noticeAlertCount: 0 }));
    render(<HomeScreen now={new Date("2026-11-29T00:00:00.000Z")} />);
    await screen.findByRole("region", { name: "ホームの数" });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByRole("link", { name: /要対応の知らせ/ })).toBeNull();
  });
});
