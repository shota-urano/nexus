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
import type { Conversation, QuestionTarget } from "../src/contracts/chat";
import type {
  ConversationCapture,
  MemoFollowup,
} from "../src/contracts/memo-followup";
import { CAPTURE_POLL_MS, ChatSheet } from "../src/screens/chat/chat-sheet";
import { MEMO_FOLLOWUP_MESSAGES } from "../src/screens/chat/memo-followup";
import { HomeScreen } from "../src/screens/home/home-screen";
import { MESSAGES } from "../src/server/shared/messages";
import type { HomeWithResearch } from "./fixtures/home";

// 17-memo-followup の実装単位2: AI チャット（SCR-006。M06）の中のメモの続き（O07〜O11、I02、A10〜A14）と、
// ホームの「メモの続き」（SCR-001-O12、A06。M02）。受け入れ基準は DD-10 TC175、TC176。

const TARGET: QuestionTarget = { kind: "article", contentId: 7 };

function conversation(conversationId = 1): Conversation {
  return {
    conversationId,
    target: TARGET,
    targetTitle: "記事の見出し",
    startedAt: "2026-11-29T07:00:00.000+09:00",
    lastSpokenAt: "2026-11-29T07:30:00.000+09:00",
  };
}

function followup(overrides: Partial<MemoFollowup> = {}): MemoFollowup {
  return {
    captureId: 7,
    memoText: "満足化が分かりやすい",
    contentTitle: "記事の見出し",
    createdAt: "2026-11-29T08:00:00.000+09:00",
    state: "awaiting_restatement",
    candidates: ["案1", "案2"],
    restatement: null,
    noConcept: false,
    restatementTaken: false,
    recalls: null,
    draftMd: null,
    completedAt: null,
    ...overrides,
  };
}

function memoCapture(
  overrides: Partial<MemoFollowup> = {},
): ConversationCapture {
  const item = followup(overrides);
  return {
    captureId: item.captureId,
    kind: "memo",
    text: item.memoText,
    createdAt: item.createdAt,
    contentTitle: item.contentTitle,
    followup: item,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const HOME: HomeWithResearch & {
  memoFollowupCount: number;
  memoFollowupConversationId: number | null;
} = {
  newCount: 0,
  unreadCount: 0,
  learning: null,
  ai: { writingCount: 0, hasFailure: false },
  picks: [],
  notices: [],
  research: { unreadCount: 0 },
  memoFollowupCount: 2,
  memoFollowupConversationId: 1,
};

let fetchMock: ReturnType<typeof vi.fn>;

// 会話1つと、その書き残しを返す。`captures` は呼ばれるたびに読む（読み直しを確かめるため）。
function stubChat(options: {
  captures: () => ConversationCapture[] | Response;
  onPut?: (body: unknown) => Response;
  messages?: unknown[];
}) {
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (method === "PUT") {
      return (options.onPut ?? (() => json({}, 500)))(
        JSON.parse(String(init?.body)),
      );
    }
    if (url.startsWith("/api/app/conversations?")) {
      return json({ items: [conversation()], nextCursor: null });
    }
    if (url === "/api/app/conversations/1") {
      return json({
        conversation: conversation(),
        messages: options.messages ?? [],
      });
    }
    if (url === "/api/app/conversations/1/captures") {
      const result = options.captures();
      return result instanceof Response ? result : json({ items: result });
    }
    if (url === "/api/app/home") return json(HOME);
    return json({}, 500);
  });
  vi.stubGlobal("fetch", fetchMock);
}

const calledUrls = () =>
  fetchMock.mock.calls.map(([input]) => String(input as RequestInfo));
const captureReads = () =>
  calledUrls().filter((url) => url === "/api/app/conversations/1/captures")
    .length;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("TC175 AI チャットの中のメモの続き（FN-045、FN-046。RD-03 R34〜R38、Q-117 の答え）", () => {
  it("会話の書き残しを発言と書いた日時の順に出し、状態ごとに出し分ける。言い直しの欄は言い直し待ちだけ", async () => {
    stubChat({
      messages: [
        {
          messageId: 1,
          conversationId: 1,
          speaker: "owner",
          bodyMd: "最初の質問",
          sentAt: "2026-11-29T07:30:00.000+09:00",
          replyState: null,
          replyToMessageId: null,
          notice: null,
        },
      ],
      captures: () => [
        memoCapture({
          captureId: 1,
          state: "awaiting_candidates",
          candidates: null,
          createdAt: "2026-11-29T07:00:00.000+09:00",
        }),
        memoCapture({ captureId: 2 }),
        {
          captureId: 3,
          kind: "try",
          text: "試したいこと",
          createdAt: "2026-11-29T08:10:00.000+09:00",
          contentTitle: null,
          followup: null,
        },
        memoCapture({
          captureId: 4,
          state: "awaiting_recall",
          restatement: "十分の線",
          restatementTaken: true,
          createdAt: "2026-11-29T08:20:00.000+09:00",
        }),
      ],
    });
    render(<ChatSheet open onClose={() => {}} target={TARGET} />);
    await waitFor(() =>
      expect(screen.getAllByTestId("capture-item")).toHaveLength(4),
    );
    const cards = screen.getAllByTestId("capture-item");
    // 書き残し1は質問より前に、ほかは後に出る。
    const list = cards[0].parentElement as HTMLElement;
    expect(
      [...list.children].map((child) => child.getAttribute("data-testid")),
    ).toEqual([
      "capture-item",
      "owner-message",
      "capture-item",
      "capture-item",
      "capture-item",
    ]);
    expect(cards[0].textContent).toContain("候補を作っています");
    expect(cards[1].textContent).toContain("言い直してください");
    expect(cards[1].textContent).toContain("候補（AI。概念にはなりません）");
    expect(within(cards[2]).queryByTestId("memo-followup")).toBeNull();
    expect(cards[3].textContent).toContain("想起と下書きを作っています");
    expect(cards[3].textContent).toContain("十分の線");
    expect(screen.getAllByLabelText("自分の言葉で言い直す")).toHaveLength(1);
    // 受け取られた後は打ち直せない。
    expect(screen.queryByRole("button", { name: "打ち直す" })).toBeNull();
  });

  it("打った文をそのまま送り、受け取られる前は打ち直せる。409 は MSG-057", async () => {
    const sent: unknown[] = [];
    let conflict = false;
    // 読み直したときも、残した言い直しを返す（サーバと同じ）。
    let current = followup();
    stubChat({
      captures: () => [{ ...memoCapture(), followup: current }],
      onPut: (body) => {
        sent.push(body);
        if (conflict) return json({ code: "state_conflict" }, 409);
        current = followup({
          state: "awaiting_recall",
          restatement: "探す前に十分の線を決める",
        });
        return json(current);
      },
    });
    render(<ChatSheet open onClose={() => {}} target={TARGET} />);
    fireEvent.change(await screen.findByLabelText("自分の言葉で言い直す"), {
      target: { value: "探す前に十分の線を決める" },
    });
    fireEvent.click(screen.getByRole("button", { name: "残す" }));
    await screen.findByText("探す前に十分の線を決める");
    expect(sent).toEqual([{ text: "探す前に十分の線を決める" }]);
    fireEvent.click(screen.getByRole("button", { name: "打ち直す" }));
    expect(
      (screen.getByLabelText("自分の言葉で言い直す") as HTMLInputElement).value,
    ).toBe("探す前に十分の線を決める");
    conflict = true;
    fireEvent.click(screen.getByRole("button", { name: "今回は概念なし" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      MEMO_FOLLOWUP_MESSAGES["MSG-057"],
    );
    expect(sent[1]).toEqual({ noConcept: true });
    expect(MEMO_FOLLOWUP_MESSAGES["MSG-057"]).toBe(MESSAGES["MSG-057"].text);
  });

  it("完了は想起と下書きを出し、下書きをコピーできる", async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    stubChat({
      captures: () => [
        memoCapture({
          state: "done",
          restatement: "十分の線",
          restatementTaken: true,
          recalls: [
            { text: "足るを知る", connection: "十分の線", source: "概念.md" },
          ],
          draftMd: "自分は、探す前に十分の線を決めておく。",
          completedAt: "2026-11-29T09:00:00.000+09:00",
        }),
      ],
    });
    render(<ChatSheet open onClose={() => {}} target={TARGET} />);
    expect(await screen.findByText("ふっと思い出し")).toBeTruthy();
    expect(screen.getByText("つながり: 十分の線")).toBeTruthy();
    expect(
      screen.getByText("投稿の下書き（NEXUS は投稿しません）"),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "コピー" }));
    await screen.findByText("コピーしました");
    expect(writeText).toHaveBeenCalledWith(
      "自分は、探す前に十分の線を決めておく。",
    );
  });

  it("下書きが30日で消えた後は、消したことを出す。概念なしには出さない", async () => {
    stubChat({
      captures: () => [
        memoCapture({
          captureId: 1,
          state: "done",
          restatement: "十分の線",
          restatementTaken: true,
          recalls: [],
          draftMd: null,
          completedAt: "2026-10-01T09:00:00.000+09:00",
        }),
        memoCapture({
          captureId: 2,
          state: "done",
          noConcept: true,
          restatementTaken: true,
          recalls: [],
          draftMd: null,
          completedAt: "2026-10-01T09:00:00.000+09:00",
        }),
      ],
    });
    render(<ChatSheet open onClose={() => {}} target={TARGET} />);
    expect(
      await screen.findAllByText("下書きは消しました（30日）"),
    ).toHaveLength(1);
  });

  it("brain-harness を待っているあいだは間を空けて読み直し、届いた候補を開き直さずに出す", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let state: "awaiting_candidates" | "awaiting_restatement" =
      "awaiting_candidates";
    stubChat({
      captures: () => [
        memoCapture(
          state === "awaiting_candidates"
            ? { state, candidates: null }
            : { state },
        ),
      ],
    });
    render(<ChatSheet open onClose={() => {}} target={TARGET} />);
    await screen.findByText("候補を作っています");
    state = "awaiting_restatement";
    await vi.advanceTimersByTimeAsync(CAPTURE_POLL_MS);
    await screen.findByText("言い直してください");
    const reads = captureReads();
    // 言い直し待ちは本人を待つので、それ以上は読み直さない。
    await vi.advanceTimersByTimeAsync(CAPTURE_POLL_MS * 2);
    expect(captureReads()).toBe(reads);
  });

  it("書き残しを読めなくても、会話は出す", async () => {
    stubChat({ captures: () => json({}, 500) });
    render(<ChatSheet open onClose={() => {}} target={TARGET} />);
    await waitFor(() => expect(captureReads()).toBe(1));
    expect(screen.queryByTestId("capture-item")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("TC176 ホームの「メモの続き」（FN-020。SCR-001-O12、A06。Q-117 の答え）", () => {
  it("言い直し待ちの数を出し、押すとその会話を AI チャットで開く", async () => {
    stubChat({ captures: () => [memoCapture()] });
    render(<HomeScreen now={new Date("2026-11-29T00:00:00.000Z")} />);
    fireEvent.click(
      await screen.findByRole("button", { name: /メモの続き 2件/ }),
    );
    await screen.findByText("言い直してください");
    // 押した会話を先に読み、その会話の対象で前の会話を並べる。
    const urls = calledUrls().filter((url) => url !== "/api/app/home");
    expect(urls[0]).toBe("/api/app/conversations/1");
    expect(urls[1]).toMatch(/^\/api\/app\/conversations\?targetContentId=7/);
  });

  it("言い直し待ちが無ければ出さない", async () => {
    stubChat({ captures: () => [] });
    fetchMock.mockImplementation(async () =>
      json({ ...HOME, memoFollowupCount: 0, memoFollowupConversationId: null }),
    );
    render(<HomeScreen now={new Date("2026-11-29T00:00:00.000Z")} />);
    await screen.findByRole("region", { name: "ホームの数" });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /メモの続き/ })).toBeNull();
  });
});
