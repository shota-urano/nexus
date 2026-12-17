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
  ThinkingDetail,
  ThinkingList,
  ThinkingTimer,
} from "../src/contracts/thinking";
import { SPARRING_TEXTS } from "../src/screens/thinking/messages";
import { timerView } from "../src/screens/thinking/sparring";
import { ThinkingScreen } from "../src/screens/thinking/thinking-screen";

// CR-046: Thinking の画面の壁打ちの回（時計、発言の記録、「直した答えを書く」、今日の本質、弱点1行の案、前の日の採点）。

const TODAY = "2026-12-01";
const AT = "2026-12-01T09:00:00.000+09:00";
const LIST: ThinkingList = {
  today: TODAY,
  isRestDay: false,
  items: [
    {
      date: TODAY,
      kind: "purpose",
      theme: "目的を言葉にする",
      status: "sparring",
      weakness: null,
    },
  ],
};

const timer = (countedSeconds: number, state = "running"): ThinkingTimer => ({
  state: state as ThinkingTimer["state"],
  countedSeconds,
  sparringSeconds: Math.max(0, countedSeconds - 180),
  lastActivityAt: AT,
  serverNow: AT,
});

function detail(overrides: Partial<ThinkingDetail> = {}): ThinkingDetail {
  return {
    date: TODAY,
    kind: "purpose",
    theme: "目的を言葉にする",
    mode: "sparring",
    topicMd: "この試みで本当に欲しいものは何か",
    answerFormatMd: "欲しいもの / 成功の線 / やめる線 / 確信度",
    evidenceMd: null,
    essenceMd: null,
    previousScoreMd:
      "昨日 70%。今日も同じ考え方を別の場面で\n\nA 半分: 最初の答えに無かった",
    status: "sparring",
    openedAt: AT,
    v1: { text: "やめる", confidence: 70, lockedAt: AT },
    adversary: { state: null, text: "", doneAt: null },
    v2: null,
    evaluation: { state: null, text: "", doneAt: null },
    turns: [
      {
        seq: 1,
        speaker: "ai",
        text: "相談の数の話がありません",
        at: AT,
        state: "done",
      },
      {
        seq: 2,
        speaker: "self",
        text: "燃えたら減るかも",
        at: AT,
        state: null,
      },
      {
        seq: 3,
        speaker: "ai",
        text: "どの数から言えますか",
        at: AT,
        state: "done",
      },
    ],
    timer: timer(17 * 60),
    weaknessAi: { state: null, doneAt: null },
    weaknessDraft: "",
    weakness: null,
    completedAt: null,
    durationMinutes: null,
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
function stub(respond: (url: string, init?: RequestInit) => Response) {
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    respond(String(input), init),
  );
  vi.stubGlobal("fetch", fetchMock);
}
const bodies = (url: string) =>
  fetchMock.mock.calls
    .filter(([input]) => String(input) === url)
    .map(([, init]) => JSON.parse(String((init as RequestInit).body)));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("TC235 壁打ちの画面（SCR-020。CR-046）", () => {
  it("時計は残り時間と「そろそろ答えを直す時間」、発言の記録を出し、発言を送り、「直した答えを書く」で v2 の欄を開く。本質は v2 の前は出さない", async () => {
    let current = detail();
    stub((url) => {
      if (url === "/api/app/thinking") return json(LIST);
      if (url === `/api/app/thinking/${TODAY}/opened`) return json(current);
      if (url === `/api/app/thinking/${TODAY}/turns`) {
        current = detail({
          turns: [
            ...detail().turns,
            { seq: 4, speaker: "self", text: "6件中2件", at: AT, state: null },
            { seq: 5, speaker: "ai", text: "", at: null, state: "queued" },
          ],
        });
        return json(current);
      }
      if (url === `/api/app/thinking/${TODAY}/timer`) return json(current);
      return json(current);
    });
    render(<ThinkingScreen />);
    const clock = await screen.findByRole("region", { name: "時計" });
    expect(within(clock).getByRole("timer").textContent).toBe("残り 3:00");
    expect(within(clock).getByText(SPARRING_TEXTS.nudge)).toBeTruthy();
    const log = screen.getByRole("region", { name: "壁打ち" });
    expect(within(log).getByText("相談の数の話がありません")).toBeTruthy();
    expect(within(log).getByText("燃えたら減るかも")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "今日の本質" })).toBeNull();
    expect(screen.queryByRole("region", { name: "直した答え" })).toBeNull();

    fireEvent.change(
      within(log).getByRole("textbox", { name: "壁打ちの発言" }),
      {
        target: { value: "6件中2件" },
      },
    );
    fireEvent.click(within(log).getByRole("button", { name: "送る" }));
    expect(await within(log).findByText("AI が考えています")).toBeTruthy();
    expect(bodies(`/api/app/thinking/${TODAY}/turns`)).toEqual([
      { text: "6件中2件" },
    ]);
    // 入力中の知らせを時計に送った。
    expect(bodies(`/api/app/thinking/${TODAY}/timer`)).toEqual([
      { action: "activity" },
    ]);
    expect(
      (within(log).getByRole("button", { name: "送る" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    fireEvent.click(within(clock).getByRole("button", { name: "中断" }));
    await vi.waitFor(() =>
      expect(bodies(`/api/app/thinking/${TODAY}/timer`)).toContainEqual({
        action: "pause",
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "直した答えを書く" }));
    const v2 = screen.getByRole("region", { name: "直した答え" });
    expect(
      within(v2).getByRole("textbox", { name: "直した答え" }),
    ).toBeTruthy();
    // 前の日の採点はいちばん下に折りたたんで出す。これまでの Essence の記録へ移れる。
    const previous = screen.getByRole("region", { name: "前の日の採点" });
    expect(previous.querySelector("details")?.open).toBe(false);
    expect(within(previous).getByText(/A 半分/)).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "これまでの Essence の記録" })
        .getAttribute("href"),
    ).toBe("/essence");
    // 本人に通じない「v1」「v2」は、画面の文字にも読み上げの名前にも出さない（2026-12-13 本人の指摘）。
    expect(document.body.textContent).not.toMatch(/v[12]/i);
    for (const el of document.querySelectorAll("[aria-label]")) {
      expect(el.getAttribute("aria-label")).not.toMatch(/v[12]/i);
    }
  });

  it("20分を過ぎたら「+n分」、30分を過ぎたら入力を閉じる。中断中と無入力は止まっていると出し、再開を出す", async () => {
    let current = detail({ timer: timer(31 * 60) });
    stub((url) => {
      if (url === "/api/app/thinking") return json(LIST);
      return json(current);
    });
    render(<ThinkingScreen />);
    const clock = await screen.findByRole("region", { name: "時計" });
    expect(within(clock).getByRole("timer").textContent).toBe("+11分");
    const log = screen.getByRole("region", { name: "壁打ち" });
    expect(within(log).getByText(SPARRING_TEXTS.stopped30)).toBeTruthy();
    expect(within(log).queryByRole("textbox")).toBeNull();
    cleanup();

    current = detail({ timer: timer(6 * 60, "paused") });
    render(<ThinkingScreen />);
    const paused = await screen.findByRole("region", { name: "時計" });
    expect(within(paused).getByText(SPARRING_TEXTS.paused)).toBeTruthy();
    expect(within(paused).getByRole("button", { name: "再開" })).toBeTruthy();
    expect(within(paused).getByRole("timer").textContent).toBe("残り 14:00");
  });

  it("v2 の後は時計を出さず、今日の本質と弱点1行の案を出し、案が無い間は作っていると出す", async () => {
    let current = detail({
      status: "awaiting_weakness",
      v2: { text: "続ける", confidence: 60, lockedAt: AT },
      essenceMd: "## 名前の前に中身\n\n思い出しやすいものを多いと見積もる。",
      timer: timer(20 * 60, "stopped"),
      weaknessAi: { state: "running", doneAt: null },
    });
    stub((url) => {
      if (url === "/api/app/thinking") return json(LIST);
      return json(current);
    });
    render(<ThinkingScreen />);
    const essence = await screen.findByRole("region", { name: "今日の本質" });
    expect(within(essence).getByText(/思い出しやすいもの/)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "時計" })).toBeNull();
    expect(screen.queryByRole("region", { name: "壁打ち" })).toBeNull();
    expect(screen.getByText("壁打ちの記録（3件）")).toBeTruthy();
    expect(screen.getByText("壁打ちの記録から案を作っています")).toBeTruthy();
    cleanup();

    current = {
      ...current,
      weaknessAi: { state: "done", doneAt: AT },
      weaknessDraft: "分母を見ない",
    };
    render(<ThinkingScreen />);
    const box = await screen.findByRole("textbox", { name: "弱点1行" });
    expect((box as HTMLInputElement).value).toBe("分母を見ない");
  });

  it("v2 の後に AI のまとめがあれば、今日の本質の欄の代わりに、直した答えの下に AI の発言の形で出す。失敗したら送り直しと今日の本質を出す（CR-048）", async () => {
    const base = detail();
    let current = detail({
      status: "awaiting_weakness",
      v2: { text: "続ける", confidence: 60, lockedAt: AT },
      essenceMd: "## 名前の前に中身\n\n思い出しやすいものを多いと見積もる。",
      timer: timer(20 * 60, "stopped"),
      turns: [
        ...base.turns,
        {
          seq: 4,
          speaker: "ai",
          text: "今日のまとめです。",
          at: AT,
          state: "done",
          summary: true,
        },
      ],
    });
    stub((url, init) => {
      if (url === "/api/app/thinking") return json(LIST);
      if (
        url === `/api/app/thinking/${TODAY}/retry` &&
        init?.method === "POST"
      ) {
        current = {
          ...current,
          turns: current.turns.map((turn) =>
            turn.summary === true ? { ...turn, state: "queued" } : turn,
          ),
        };
      }
      return json(current);
    });
    render(<ThinkingScreen />);
    const summary = await screen.findByRole("region", { name: "今日のまとめ" });
    expect(within(summary).getByText("AI（今日のまとめ）")).toBeTruthy();
    expect(within(summary).getByText("今日のまとめです。")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "今日の本質" })).toBeNull();
    // 壁打ちの記録の数にまとめを入れない。
    expect(screen.getByText("壁打ちの記録（3件）")).toBeTruthy();
    cleanup();

    current = {
      ...current,
      turns: current.turns.map((turn) =>
        turn.summary === true
          ? { ...turn, text: "", at: null, state: "running" }
          : turn,
      ),
    };
    render(<ThinkingScreen />);
    expect(
      await screen.findByText("AI が今日のまとめを書いています"),
    ).toBeTruthy();
    cleanup();

    current = {
      ...current,
      turns: current.turns.map((turn) =>
        turn.summary === true ? { ...turn, state: "failed" } : turn,
      ),
    };
    render(<ThinkingScreen />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("今日のまとめ");
    const failed = screen.getByRole("region", { name: "今日のまとめ" });
    expect(screen.getByRole("region", { name: "今日の本質" })).toBeTruthy();
    fireEvent.click(within(failed).getByRole("button", { name: "送り直す" }));
    await waitFor(() =>
      expect(bodies(`/api/app/thinking/${TODAY}/retry`)).toEqual([
        { step: "sparring" },
      ]),
    );
  });

  it("時計の表示は、受け取ってからの秒を足し、最後の入力から10分で止まったとみなす（数えた秒は最後の入力の時刻まで）", () => {
    const base = { ...timer(100), lastActivityAt: AT, serverNow: AT };
    expect(timerView(base, 1000, 61_000)).toEqual({
      state: "running",
      counted: 160,
    });
    // サーバと同じく最後の入力の時刻で止める（受け取った時点で最後の入力から 60 秒）。
    const later = { ...base, serverNow: "2026-12-01T09:01:00.000+09:00" };
    expect(timerView(later, 1000, 1000 + 11 * 60 * 1000)).toEqual({
      state: "idle",
      counted: 40,
    });
  });

  it("入力中の知らせの応答が、その後の v1 の確定より遅れて届いても、確定した v1 を戻さない（Codex の点検の指摘）", async () => {
    const before = detail({
      status: "not_started",
      v1: null,
      turns: [],
      timer: timer(60),
    });
    const after = detail({
      turns: [{ seq: 1, speaker: "ai", text: "", at: null, state: "queued" }],
    });
    let releaseActivity: (response: Response) => void = () => {};
    const activity = new Promise<Response>((resolve) => {
      releaseActivity = resolve;
    });
    fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/app/thinking") return json(LIST);
      if (url.endsWith("/opened")) return json(before);
      if (url.endsWith("/timer")) return activity;
      if (url.endsWith("/answers/v1")) return json(after);
      return json(after);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<ThinkingScreen />);
    const v1 = await screen.findByRole("region", { name: "最初の答え" });
    fireEvent.change(within(v1).getByRole("textbox", { name: "最初の答え" }), {
      target: { value: "やめる" },
    });
    fireEvent.change(
      within(v1).getByRole("combobox", { name: "最初の答えの確信度" }),
      { target: { value: "70" } },
    );
    fireEvent.click(within(v1).getByRole("button", { name: "確定" }));
    fireEvent.click(screen.getByRole("button", { name: "確定する" }));
    expect(
      await screen.findByText("最初の答え（確信度 70%。確定済み）"),
    ).toBeTruthy();
    releaseActivity(json(before));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByText("最初の答え（確信度 70%。確定済み）")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "最初の答え" })).toBeNull();
  });
});
