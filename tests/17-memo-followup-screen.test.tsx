// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MemoFollowup } from "../src/contracts/memo-followup";
import {
  MEMO_FOLLOWUP_MESSAGES,
  MemoFollowupSection,
} from "../src/screens/lists/memo-followups";
import { MESSAGES } from "../src/server/shared/messages";

// 17-memo-followup の実装単位2: Inbox の先頭の「メモの続き」（M05。SCR-007-O05〜O10、I01、A04〜A08）。
// 受け入れ基準は DD-10 TC175。

function followup(overrides: Partial<MemoFollowup> = {}): MemoFollowup {
  return {
    captureId: 7,
    memoText: "満足化が分かりやすい",
    contentTitle: "教養 W04_D01",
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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

let fetchMock: ReturnType<typeof vi.fn>;

function stub(
  items: MemoFollowup[],
  onPut: (body: unknown) => Response = () => json({}),
) {
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    init?.method === "PUT"
      ? onPut(JSON.parse(String(init.body)))
      : json({ items }),
  );
  vi.stubGlobal("fetch", fetchMock);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC175 Inbox のメモの続き（FN-045、FN-046。RD-03 R34〜R38）", () => {
  it("1件も無ければ節を出さない", async () => {
    stub([]);
    render(<MemoFollowupSection />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByRole("region", { name: "メモの続き" })).toBeNull();
  });

  it("状態ごとの表示。候補は概念にならないと書き、言い直しの欄は言い直し待ちだけに出す", async () => {
    stub([
      followup({
        captureId: 1,
        state: "awaiting_candidates",
        candidates: null,
      }),
      followup({ captureId: 2 }),
      followup({
        captureId: 3,
        state: "awaiting_recall",
        restatement: "十分の線",
        restatementTaken: true,
      }),
    ]);
    render(<MemoFollowupSection />);
    const cards = await screen.findAllByTestId("memo-followup");
    expect(cards).toHaveLength(3);
    expect(cards[0]?.textContent).toContain("候補を作っています");
    expect(cards[1]?.textContent).toContain("言い直してください");
    expect(cards[1]?.textContent).toContain("候補（AI。概念にはなりません）");
    expect(cards[2]?.textContent).toContain("想起と下書きを作っています");
    expect(cards[2]?.textContent).toContain("十分の線");
    expect(screen.getAllByLabelText("自分の言葉で言い直す")).toHaveLength(1);
    // 受け取られた後は打ち直せない。
    expect(screen.queryByRole("button", { name: "打ち直す" })).toBeNull();
  });

  it("打った文をそのまま送り、受け取られる前は打ち直せる", async () => {
    const sent: unknown[] = [];
    stub([followup()], (body) => {
      sent.push(body);
      return json(
        followup({
          state: "awaiting_recall",
          restatement: "探す前に十分の線を決める",
        }),
      );
    });
    render(<MemoFollowupSection />);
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
  });

  it("今回は概念なしを送れる。409 は MSG-057 を出す", async () => {
    const sent: unknown[] = [];
    stub([followup()], (body) => {
      sent.push(body);
      return json({ code: "state_conflict" }, 409);
    });
    render(<MemoFollowupSection />);
    fireEvent.click(
      await screen.findByRole("button", { name: "今回は概念なし" }),
    );
    expect((await screen.findByRole("alert")).textContent).toBe(
      MEMO_FOLLOWUP_MESSAGES["MSG-057"],
    );
    expect(sent).toEqual([{ noConcept: true }]);
    expect(MEMO_FOLLOWUP_MESSAGES["MSG-057"]).toBe(MESSAGES["MSG-057"].text);
  });

  it("完了は想起と下書きを出し、下書きをコピーできる", async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    stub([
      followup({
        state: "done",
        restatement: "十分の線",
        restatementTaken: true,
        recalls: [
          { text: "足るを知る", connection: "十分の線", source: "概念.md" },
        ],
        draftMd: "自分は、探す前に十分の線を決めておく。",
        completedAt: "2026-11-29T09:00:00.000+09:00",
      }),
    ]);
    render(<MemoFollowupSection />);
    expect(await screen.findByText("ふっと思い出し")).toBeTruthy();
    expect(
      screen.getByText("投稿の下書き（NEXUS は投稿しません）"),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "コピー" }));
    await screen.findByText("コピーしました");
    expect(writeText).toHaveBeenCalledWith(
      "自分は、探す前に十分の線を決めておく。",
    );
  });

  it("読めなければ MSG-019 を出す", async () => {
    stub([]);
    fetchMock.mockImplementation(async () => json({}, 500));
    render(<MemoFollowupSection />);
    expect((await screen.findByRole("status")).textContent).toBe(
      MESSAGES["MSG-019"].text,
    );
  });
});
