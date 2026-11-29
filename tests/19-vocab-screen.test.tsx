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
import type { VocabStateView, VocabWord } from "../src/contracts/vocab";
import { gradeAnswer } from "../src/screens/vocab/grading";
import { VOCAB_MESSAGES } from "../src/screens/vocab/messages";
import { VocabEntry } from "../src/screens/vocab/vocab-entry";
import { VocabScreen } from "../src/screens/vocab/vocab-screen";
import { MESSAGES } from "../src/server/shared/messages";

// 19-vocab の実装単位2: 単語帳の画面（SCR-018。M42）と、English の一覧の先頭の行（SCR-004-O04）。
// CR-034。受け入れ基準は DD-10 TC187〜TC189。

const STATE: VocabStateView = {
  today: "2026-12-01",
  learn: [
    {
      wordId: 1,
      word: "borrow",
      meaning: "［日常］借りる",
      example: "borrow a pen → ペンを借りる",
    },
  ],
  due: [
    {
      wordId: 2,
      word: "invoice",
      meaning: "請求書",
      example: "send an invoice → 請求書を送る",
      hint: "send an ___ → 請求書を送る",
      streak: 4,
      retry: false,
    },
    {
      wordId: 3,
      word: "latency",
      meaning: "応答までの遅れ",
      example: "high latency → 応答が遅い",
      hint: "high ___ → 応答が遅い",
      streak: 1,
      retry: false,
    },
  ],
};

function word(overrides: Partial<VocabWord> = {}): VocabWord {
  return {
    wordId: 2,
    word: "invoice",
    meaning: "請求書",
    example: "",
    state: "learning",
    firstDate: "2026-09-23",
    lastDate: "2026-10-21",
    streak: 4,
    nextDate: "2026-11-25",
    lastResult: "○（10-21）",
    ...overrides,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

let fetchMock: ReturnType<typeof vi.fn>;
const sent: { url: string; method: string; body: unknown }[] = [];

function stub(
  respond: (url: string, method: string, body: unknown) => Response | null,
) {
  sent.length = 0;
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body =
      typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    if (method !== "GET") sent.push({ url, method, body });
    const answer = respond(url, method, body);
    if (answer !== null) return answer;
    if (url === "/api/app/vocab") return json(STATE);
    if (url === "/api/app/vocab/words" && method === "GET") {
      return json({
        items: [
          word(),
          word({
            wordId: 1,
            word: "borrow",
            meaning: "借りる",
            state: "unlearned",
            lastDate: null,
            nextDate: null,
            lastResult: "",
          }),
        ],
      });
    }
    return json(word());
  });
  vi.stubGlobal("fetch", fetchMock);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("TC187 覚える（FN-051、FN-052、FN-054。SCR-018-O01、A02、A07）", () => {
  it("未学習の語を語・意味・例で並べ、learned で一覧から消える。語を足せる。同じ語は MSG-062", async () => {
    stub((url, method, body) => {
      if (url === "/api/app/vocab/words" && method === "POST") {
        return (body as { word: string }).word === "borrow"
          ? json({ error: { code: "duplicate" } }, 409)
          : json(word({ wordId: 9, word: "stale", state: "unlearned" }), 201);
      }
      return null;
    });
    render(<VocabScreen />);
    const item = await screen.findByTestId("learn-item");
    expect(item.textContent).toContain("borrow");
    expect(item.textContent).toContain("［日常］借りる");
    expect(item.textContent).toContain("borrow a pen → ペンを借りる");
    expect(screen.getByRole("tab", { name: "覚える 1" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "復習 2" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "learned" }));
    await waitFor(() => expect(screen.queryByTestId("learn-item")).toBeNull());
    expect(sent[0]).toMatchObject({
      url: "/api/app/vocab/words/1/learned",
      method: "POST",
    });
    expect(screen.getByText(VOCAB_MESSAGES["MSG-064"])).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "語を足す" }));
    const form = screen.getByRole("form", { name: "語を足す" });
    fireEvent.change(within(form).getByLabelText("語"), {
      target: { value: "borrow" },
    });
    fireEvent.change(within(form).getByLabelText("意味"), {
      target: { value: "借りる" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "足す" }));
    expect((await within(form).findByRole("alert")).textContent).toBe(
      "「borrow」はもう単語帳にあります。",
    );
    expect(VOCAB_MESSAGES["MSG-062"]).toBe(MESSAGES["MSG-062"].text);
  });
});

describe("TC188 復習（FN-053。SCR-018-O02〜O05、A03〜A05）", () => {
  it("訳と伏せたヒントを出し、書いた英語を判定する。判定を直して送り、× はその日の最後にもう一度出る。あとでは最後に回す", async () => {
    stub(() => null);
    localStorage.setItem("vocab-tab", "review");
    render(<VocabScreen />);
    expect((await screen.findByTestId("review-prompt")).textContent).toBe(
      "請求書",
    );
    expect(screen.getByText("send an ___ → 請求書を送る")).toBeTruthy();
    // あとで: invoice を最後に回す。
    fireEvent.click(screen.getByRole("button", { name: "あとで" }));
    expect(screen.getByTestId("review-prompt").textContent).toBe(
      "応答までの遅れ",
    );
    fireEvent.change(screen.getByLabelText("英語で書く"), {
      target: { value: "latensy" },
    });
    fireEvent.click(screen.getByRole("button", { name: "答える" }));
    expect(screen.getByTestId("verdict").textContent).toBe("△ 綴りが近い");
    // 本人が × に直して送る。
    fireEvent.click(screen.getByRole("radio", { name: "×" }));
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({
      url: "/api/app/vocab/words/3/answers",
      method: "POST",
      body: { grade: "x", answer: "latensy", retry: false },
    });
    // 次は invoice、その後に latency のやり直し。
    expect((await screen.findByTestId("review-prompt")).textContent).toBe(
      "請求書",
    );
    fireEvent.change(screen.getByLabelText("英語で書く"), {
      target: { value: "Invoice." },
    });
    fireEvent.click(screen.getByRole("button", { name: "答える" }));
    expect(screen.getByTestId("verdict").textContent).toBe("○ 正解");
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(await screen.findByText(/もう一度/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "あとで" })).toBeNull();
    fireEvent.change(screen.getByLabelText("英語で書く"), {
      target: { value: "latency" },
    });
    fireEvent.click(screen.getByRole("button", { name: "答える" }));
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));
    await waitFor(() => expect(sent).toHaveLength(3));
    expect(sent[2].body).toEqual({
      grade: "o",
      answer: "latency",
      retry: true,
    });
    expect(await screen.findByText(VOCAB_MESSAGES["MSG-065"])).toBeTruthy();
  });

  it("判定の決まり: そろえて一致なら ○、2文字までの違いは △、ほかは ×", () => {
    expect(gradeAnswer("  Breaking  Change. ", "breaking change")).toBe("o");
    expect(gradeAnswer("deprecat", "deprecate")).toBe("d");
    expect(gradeAnswer("de", "deprecate")).toBe("x");
    expect(gradeAnswer("", "x")).toBe("x");
  });

  it("ほかの端末で答え済み（409）なら MSG-063 を出して読み直す", async () => {
    stub((url) =>
      url.endsWith("/answers")
        ? json({ error: { code: "state_conflict" } }, 409)
        : null,
    );
    localStorage.setItem("vocab-tab", "review");
    render(<VocabScreen />);
    await screen.findByTestId("review-prompt");
    fireEvent.click(screen.getByRole("button", { name: "答える" }));
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      VOCAB_MESSAGES["MSG-063"],
    );
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.filter(
          ([input]) => String(input) === "/api/app/vocab",
        ),
      ).toHaveLength(2),
    );
  });
});

describe("TC189 全部の語と、English の一覧の行（FN-054、SCR-018-O06、A08、A09、SCR-004-O04）", () => {
  it("語を探し、直す、確かめてから消す", async () => {
    stub(() => null);
    localStorage.setItem("vocab-tab", "all");
    render(<VocabScreen />);
    expect(await screen.findAllByTestId("word-row")).toHaveLength(2);
    fireEvent.change(screen.getByLabelText("語を探す"), {
      target: { value: "請求" },
    });
    const [row] = screen.getAllByTestId("word-row");
    expect(screen.getAllByTestId("word-row")).toHaveLength(1);
    expect(row.textContent).toContain("学習中・次は 2026-11-25・○（10-21）");
    fireEvent.click(within(row).getByRole("button", { name: "直す" }));
    const form = screen.getByRole("form", { name: "語を直す" });
    fireEvent.change(within(form).getByLabelText("意味"), {
      target: { value: "請求書（インボイス）" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "直す" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({
      url: "/api/app/vocab/words/2",
      method: "PUT",
      body: { word: "invoice", meaning: "請求書（インボイス）", example: "" },
    });
    fireEvent.click(
      within(await screen.findByTestId("word-row")).getByRole("button", {
        name: "消す",
      }),
    );
    expect(
      screen.getByText(
        "「invoice」を単語帳から消します。答えの記録も消えます。消しますか。",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "消す" }).at(-1)!);
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toMatchObject({
      url: "/api/app/vocab/words/2",
      method: "DELETE",
    });
  });

  it("English の一覧の先頭に、覚えると復習の数と、単語帳への道を出す", async () => {
    stub(() => null);
    render(<VocabEntry />);
    const link = screen.getByTestId("vocab-entry");
    expect(link.getAttribute("href")).toBe("/english/vocab");
    await waitFor(() => expect(link.textContent).toContain("覚える 1・復習 2"));
  });
});

describe("TC190 ホームの English のカードの復習の数（FN-020。SCR-001-O14。V3 の答え）", () => {
  it("復習の期日の語があれば「復習 n語」を足す。無ければ足さない", async () => {
    const home = {
      newCount: 0,
      unreadCount: 0,
      learning: { contentId: 7, learningTheme: "文型", isCompleted: false },
      ai: { writingCount: 0, hasFailure: false },
      picks: [],
      notices: [],
      research: { unreadCount: 0 },
      essence: null,
      memoFollowupCount: 0,
      memoFollowupConversationId: null,
      noticeAlertCount: 0,
      vocabDueCount: 5,
    };
    stub((url) => (url === "/api/app/home" ? json(home) : null));
    const { HomeScreen } = await import("../src/screens/home/home-screen");
    render(<HomeScreen now={new Date("2026-12-01T00:00:00.000Z")} />);
    await waitFor(() =>
      expect(screen.getByTestId("card-english").textContent).toContain(
        "文型・復習 5語",
      ),
    );
    cleanup();
    stub((url) =>
      url === "/api/app/home" ? json({ ...home, vocabDueCount: 0 }) : null,
    );
    render(<HomeScreen now={new Date("2026-12-01T00:00:00.000Z")} />);
    await waitFor(() =>
      expect(screen.getByTestId("card-english").textContent).toContain("文型"),
    );
    expect(screen.getByTestId("card-english").textContent).not.toContain(
      "復習",
    );
  });
});
