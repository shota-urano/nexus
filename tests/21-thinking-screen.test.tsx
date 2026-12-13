// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ThinkingDetail, ThinkingList } from "../src/contracts/thinking";
import { FeatureCards } from "../src/screens/home/feature-cards";
import { FEATURES } from "../src/screens/home/features";
import {
  THINKING_MESSAGES,
  aiFailedText,
} from "../src/screens/thinking/messages";
import { ThinkingScreen } from "../src/screens/thinking/thinking-screen";
import { MESSAGES } from "../src/server/shared/messages";
import type { HomeWithResearch } from "./fixtures/home";

// 21-thinking の実装単位3: Thinking の画面 SCR-020（M46）と、ホームの HUD の Thinking とカード（M02）。
// CR-038。受け入れ基準は DD-10 TC208、TC209。

const TODAY = "2026-12-01";
const AT = "2026-12-01T09:00:00.000+09:00";

const LIST: ThinkingList = {
  today: TODAY,
  isRestDay: false,
  items: [
    {
      date: TODAY,
      kind: "judgment",
      theme: "限定合理性",
      status: "not_started",
      weakness: null,
    },
    {
      date: "2026-11-30",
      kind: "question",
      theme: "問いの立て方",
      status: "awaiting_v2",
      weakness: null,
    },
    {
      date: "2026-11-27",
      kind: "taste",
      theme: "良い文",
      status: "done",
      weakness: "例を出さずに断定する",
    },
  ],
};

const ai = (
  state: ThinkingDetail["adversary"]["state"],
  text = "",
  doneAt: string | null = null,
) => ({ state, text, doneAt });

function detail(overrides: Partial<ThinkingDetail> = {}): ThinkingDetail {
  return {
    date: TODAY,
    kind: "judgment",
    theme: "限定合理性",
    mode: "classic",
    topicMd: "いちばんよいものを選ぶべきか",
    answerFormatMd: "結論、根拠、反対の意見",
    evidenceMd: null,
    essenceMd: null,
    previousScoreMd: null,
    status: "not_started",
    openedAt: AT,
    v1: null,
    adversary: ai(null),
    v2: null,
    evaluation: ai(null),
    turns: [],
    timer: null,
    weaknessAi: { state: null, doneAt: null },
    weaknessDraft: "",
    weakness: null,
    completedAt: null,
    durationMinutes: null,
    ...overrides,
  };
}

const LOCKED_V1 = { text: "私の答え", confidence: 70, lockedAt: AT };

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
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("TC208 Thinking の画面（SCR-020。FN-061〜FN-063）", () => {
  it("今日のお題を開き、確信度が無いと確定できず、確認してから v1 を固定する。持ち越しと過去が出て、チャットの入口が無い", async () => {
    let current = detail();
    stub((url, init) => {
      if (url === "/api/app/thinking") return json(LIST);
      if (url === `/api/app/thinking/${TODAY}/opened`) return json(current);
      if (url === `/api/app/thinking/${TODAY}/answers/v1`) {
        const body = JSON.parse(String(init?.body)) as {
          text: string;
          confidence: number;
        };
        current = detail({
          status: "awaiting_adversary",
          evidenceMd: "証拠: 満足化",
          v1: { text: body.text, confidence: body.confidence, lockedAt: AT },
          adversary: ai("queued"),
        });
        return json(current);
      }
      if (url === `/api/app/thinking/${TODAY}`) return json(current);
      return json({}, 500);
    });
    render(<ThinkingScreen />);
    expect(
      await screen.findByText("いちばんよいものを選ぶべきか"),
    ).toBeTruthy();
    expect(screen.getByText(/2026-11-30|11月30日/)).toBeTruthy();
    expect(
      within(screen.getByRole("region", { name: "持ち越し" })).getByText(
        /続きから/,
      ),
    ).toBeTruthy();
    expect(
      within(screen.getByRole("region", { name: "過去の記録" })).getByText(
        "例を出さずに断定する",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "AI に質問" })).toBeNull();
    expect(screen.queryByText("証拠パック")).toBeNull();

    const v1 = screen.getByRole("region", { name: "最初の答え" });
    fireEvent.change(within(v1).getByRole("textbox", { name: "最初の答え" }), {
      target: { value: "私の答え" },
    });
    const confirm = within(v1).getByRole("button", { name: "確定" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(
      within(v1).getByRole("combobox", { name: "最初の答えの確信度" }),
      {
        target: { value: "70" },
      },
    );
    fireEvent.click(confirm);
    expect(screen.getByText(THINKING_MESSAGES["MSG-073"])).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(calls("PUT", `/api/app/thinking/${TODAY}/answers/v1`)).toHaveLength(
      0,
    );
    fireEvent.click(confirm);
    fireEvent.click(screen.getByRole("button", { name: "確定する" }));
    expect(
      await screen.findByText("最初の答え（確信度 70%。確定済み）"),
    ).toBeTruthy();
    expect(screen.getByText("証拠パック")).toBeTruthy();
    expect(screen.getByText("反論を作っています")).toBeTruthy();
    expect(
      calls("PUT", `/api/app/thinking/${TODAY}/answers/v1`).map(([, init]) =>
        JSON.parse(String((init as RequestInit).body)),
      ),
    ).toEqual([{ text: "私の答え", confidence: 70 }]);
  });

  it("処理中は読み直して反論を出し、失敗は MSG-074 と送り直す。評価の後は弱点の下書きが入り、完了と所要時間が出る", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let current = detail({
      status: "awaiting_adversary",
      v1: LOCKED_V1,
      adversary: ai("running", "途中"),
    });
    stub((url) => {
      if (url === "/api/app/thinking") return json(LIST);
      if (url === `/api/app/thinking/${TODAY}/opened`) return json(current);
      if (url === `/api/app/thinking/${TODAY}`) return json(current);
      if (url === `/api/app/thinking/${TODAY}/retry`) {
        current = detail({
          status: "awaiting_adversary",
          v1: LOCKED_V1,
          adversary: ai("queued"),
        });
        return json(current);
      }
      if (url === `/api/app/thinking/${TODAY}/weakness`) {
        current = {
          ...current,
          status: "done",
          weakness: "根拠を数で示さない",
          completedAt: "2026-12-01T10:30:00.000+09:00",
          durationMinutes: 90,
        };
        return json(current);
      }
      return json({}, 500);
    });
    render(<ThinkingScreen />);
    expect(await screen.findByText("途中")).toBeTruthy();
    current = detail({
      status: "awaiting_adversary",
      v1: LOCKED_V1,
      adversary: ai("failed", "途中"),
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(await screen.findByText(aiFailedText("反論"))).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "送り直す" }));
    expect(await screen.findByText("反論を作っています")).toBeTruthy();

    current = detail({
      status: "awaiting_weakness",
      v1: LOCKED_V1,
      adversary: ai("done", "反論の本文", AT),
      v2: { text: "答え直し", confidence: 80, lockedAt: AT },
      evaluation: ai("done", "評価の本文\n\n弱点: 根拠を数で示さない", AT),
      weaknessDraft: "根拠を数で示さない",
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    const field = await screen.findByRole("textbox", { name: "弱点1行" });
    expect((field as HTMLInputElement).value).toBe("根拠を数で示さない");
    fireEvent.click(
      within(screen.getByRole("region", { name: "弱点1行" })).getByRole(
        "button",
        { name: "確定" },
      ),
    );
    expect(await screen.findByText("完了（所要時間 90分）")).toBeTruthy();
  });

  it("お題が0件なら MSG-072、土日は「今日はお休み」。画面の MSG はサーバの MSG と同じ", async () => {
    stub((url) =>
      url === "/api/app/thinking"
        ? json({ today: TODAY, isRestDay: false, items: [] })
        : json({}, 500),
    );
    render(<ThinkingScreen />);
    expect(await screen.findByText(THINKING_MESSAGES["MSG-072"])).toBeTruthy();
    cleanup();
    stub((url) =>
      url === "/api/app/thinking"
        ? json({ today: "2026-12-05", isRestDay: true, items: [] })
        : json({}, 500),
    );
    render(<ThinkingScreen />);
    expect(await screen.findByText("今日はお休み")).toBeTruthy();
    for (const [id, text] of Object.entries(THINKING_MESSAGES)) {
      expect(MESSAGES[id as keyof typeof MESSAGES].text).toBe(text);
    }
  });
});

const HOME: HomeWithResearch & {
  thinking: {
    isRestDay: boolean;
    today: {
      date: string;
      kind: "judgment";
      status: "awaiting_adversary" | "sparring";
      previousScoreLine: string | null;
    } | null;
    carryoverCount: number;
  };
} = {
  newCount: 0,
  unreadCount: 0,
  learning: null,
  ai: { writingCount: 0, hasFailure: false },
  picks: [],
  notices: [],
  research: { unreadCount: 0 },
  thinking: {
    isRestDay: false,
    today: {
      date: TODAY,
      kind: "judgment",
      status: "awaiting_adversary",
      previousScoreLine: null,
    },
    carryoverCount: 1,
  },
};

describe("TC209 ホームの HUD の Essence（Thinking をまとめた）とカード（SCR-001-O01、O16。CR-046）", () => {
  function card(home: typeof HOME) {
    render(
      <FeatureCards
        features={FEATURES}
        selected={2}
        home={home}
        narrow={false}
        reduceMotion={true}
        onPick={() => {}}
        onOpenChat={() => {}}
        onOpen={() => {}}
      />,
    );
    return screen.getByTestId("card-essence");
  }

  it("HUD は8つで、Essence の1つが `/thinking` に入る。English は別のまま。カードは種目・進み具合・持ち越しと前の日の採点の1行目", async () => {
    expect(FEATURES).toHaveLength(8);
    expect(FEATURES.map((f) => f.key)).not.toContain("thinking");
    expect(FEATURES.map((f) => f.key).slice(0, 4)).toEqual([
      "news",
      "english",
      "essence",
      "research",
    ]);
    expect(FEATURES[1]).toMatchObject({ name: "English", href: "/english" });
    expect(FEATURES[2]).toMatchObject({
      name: "Essence",
      href: "/thinking",
      notice: null,
    });
    expect(card(HOME).textContent).toContain("判断・反論待ち・持ち越し 1件");
    cleanup();
    const scored = card({
      ...HOME,
      thinking: {
        isRestDay: false,
        today: {
          date: TODAY,
          kind: "judgment",
          status: "sparring",
          previousScoreLine: "昨日 70%。今日も同じ考え方を別の場面で",
        },
        carryoverCount: 0,
      },
    });
    expect(scored.textContent).toContain("判断・壁打ち中");
    expect(within(scored).getByTestId("previous-score").textContent).toBe(
      "昨日 70%。今日も同じ考え方を別の場面で",
    );
    cleanup();
    expect(
      card({
        ...HOME,
        thinking: { isRestDay: false, today: null, carryoverCount: 0 },
      }).textContent,
    ).toContain("今日のお題");
    cleanup();
    const carry = card({
      ...HOME,
      thinking: { isRestDay: false, today: null, carryoverCount: 2 },
    }).textContent;
    expect(carry).toContain("持ち越し 2件");
    expect(carry).not.toContain("今日はお休み");
  });
});
