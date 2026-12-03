// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EnglishSetDetail } from "../src/contracts/english";
import type { EssenceSetDetail } from "../src/contracts/essence";
import { EnglishStudy } from "../src/screens/english/english-study";
import { EssenceStudy } from "../src/screens/essence/essence-study";
import {
  SAVE_HINT,
  SAVE_LABEL,
  UNSAVE_LABEL,
} from "../src/screens/english/study-state-buttons";
import { MESSAGES } from "../src/server/shared/messages";

// 09-english と 15-essence の CR-035 の実装単位: 学習の画面の「保存」「保存を外す」
// （BD-03 SCR-005-A08、SCR-013-A08、FN-006）。受け入れ基準は DD-10 TC191、TC192。
// CR-041 で、ボタンの言葉を「Library に保存」「Library から外す」にして説明を添え、「未読に戻す」（A12）を外した。

type State = { isRead: boolean; isSaved: boolean };

function english(state: State, completed: boolean): EnglishSetDetail {
  return {
    contentId: 7,
    learningTheme: "現在形の使い方",
    targetDate: "2026-12-01",
    lessonMd: "# 現在形\n\n習慣を表す。",
    problems: [
      {
        no: 1,
        kind: "quiz",
        questionMd: "正しいものを選ぶ",
        answerMd: "正解は b",
        answerType: "choice",
        expected: "b",
        choices: ["a", "b"],
      },
    ],
    closingMd: null,
    reading: null,
    state: { contentId: 7, isNew: false, ...state },
    lastAnswer: completed
      ? {
          contentId: 7,
          grades: [{ no: 1, grade: "o", answer: "b" }],
          completedAt: "2026-11-30T21:15:00.000+09:00",
        }
      : null,
  };
}

function essence(state: State, completed: boolean): EssenceSetDetail {
  return {
    contentId: 7,
    unitTitle: "合理的選択モデル",
    targetDate: "2026-12-01",
    lessonMd: "読み物の本文。",
    problems: [{ no: 1, questionMd: "何を数えますか。", answerMd: null }],
    closingMd: null,
    hasImage: false,
    state: { contentId: 7, isNew: false, ...state },
    lastAnswer: completed
      ? {
          contentId: 7,
          answers: [{ no: 1, answer: "雨の日" }],
          completedAt: "2026-11-30T21:15:00.000+09:00",
        }
      : null,
    grading: null,
  };
}

const MSG_003_SAVE = MESSAGES["MSG-003"].text.replace("{操作}", "保存");

type Call = { url: string; method: string; body: unknown };

let fetchMock: ReturnType<typeof vi.fn>;
let calls: Call[];
let server: State;
let failWith: number | null;
let hold: Promise<void> | null;

// 内容の状態の API（`setRead`、`setSaved`）と、完了の API の偽物。
function installApi(kind: "english" | "essence") {
  fetchMock.mockImplementation(
    async (url: string, init: RequestInit | undefined) => {
      const method = init?.method ?? "GET";
      const body =
        init?.body === undefined ? undefined : JSON.parse(String(init.body));
      calls.push({ url, method, body });
      if (hold !== null) await hold;
      if (failWith !== null) return new Response("", { status: failWith });
      if (url === "/api/app/contents/7/saved") {
        server = { ...server, isSaved: (body as { isSaved: boolean }).isSaved };
      } else if (url === "/api/app/contents/7/read") {
        server = { ...server, isRead: (body as { isRead: boolean }).isRead };
      } else if (url.endsWith("/answer") && method === "PUT") {
        server = { ...server, isRead: true };
        return kind === "english"
          ? Response.json({
              contentId: 7,
              grades: (body as { grades: unknown }).grades,
              completedAt: "2026-12-01T21:00:00.000+09:00",
            })
          : Response.json({
              contentId: 7,
              answers: (body as { answers: unknown }).answers,
              completedAt: "2026-12-01T21:00:00.000+09:00",
            });
      } else if (url === "/api/app/essence/sets/7") {
        return Response.json(essence(server, true));
      } else {
        throw new Error(`呼ばない API: ${method} ${url}`);
      }
      return Response.json({ contentId: 7, isNew: false, ...server });
    },
  );
}

beforeEach(() => {
  fetchMock = vi.fn();
  calls = [];
  failWith = null;
  hold = null;
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const group = () => screen.getByRole("group", { name: "教材の保存" });
const button = (name: string) => within(group()).getByRole("button", { name });
const stateCalls = () =>
  calls.filter((call) => call.url.startsWith("/api/app/contents/"));

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

const CASES = [
  {
    tc: "TC191 英語の学習 SCR-005-A08、A12",
    kind: "english" as const,
    render: (state: State, completed: boolean) =>
      render(<EnglishStudy set={english(state, completed)} />),
    // 採点の段まで進んで完了する。
    complete: async () => {
      fireEvent.click(screen.getByRole("button", { name: "問題へ" }));
      fireEvent.click(screen.getByRole("radio", { name: "b" }));
      // 問題は1問なので、1問目の「次の問題」の場所に「採点へ」が出る（CR-041）。
      fireEvent.click(screen.getByRole("button", { name: "採点へ" }));
      fireEvent.click(screen.getByRole("button", { name: "完了" }));
      await screen.findByRole("status");
    },
  },
  {
    tc: "TC192 Essence の学習 SCR-013-A08、A12",
    kind: "essence" as const,
    render: (state: State, completed: boolean) =>
      render(<EssenceStudy set={essence(state, completed)} />),
    complete: async () => {
      fireEvent.click(screen.getByRole("button", { name: "問題へ" }));
      fireEvent.change(screen.getByRole("textbox", { name: "問題 1 の答え" }), {
        target: { value: "雨の日" },
      });
      fireEvent.click(screen.getByRole("button", { name: "完了" }));
      await screen.findByRole("region", { name: "採点の段" });
    },
  },
];

describe.each(CASES)("$tc（CR-035、CR-041）", (item) => {
  it("「Library に保存」で setSaved true を1回呼んで「Library から外す」に替わり、もう一度押すと外す", async () => {
    server = { isRead: false, isSaved: false };
    installApi(item.kind);
    item.render(server, false);
    fireEvent.click(button(SAVE_LABEL));
    expect(
      await screen.findByRole("button", { name: UNSAVE_LABEL }),
    ).toBeDefined();
    fireEvent.click(button(UNSAVE_LABEL));
    expect(
      await screen.findByRole("button", { name: SAVE_LABEL }),
    ).toBeDefined();
    expect(stateCalls()).toEqual([
      {
        url: "/api/app/contents/7/saved",
        method: "PUT",
        body: { isSaved: true },
      },
      {
        url: "/api/app/contents/7/saved",
        method: "PUT",
        body: { isSaved: false },
      },
    ]);
  });

  it("「Library に保存」の横に、保存すると Library から開けることの説明を出す", () => {
    server = { isRead: false, isSaved: false };
    installApi(item.kind);
    item.render(server, false);
    expect(SAVE_LABEL).toBe("Library に保存");
    expect(UNSAVE_LABEL).toBe("Library から外す");
    expect(within(group()).getByText(SAVE_HINT)).toBeDefined();
  });

  it("「未読に戻す」は既読でも出さず、完了した後も出さない。setRead を呼ばない（CR-041）", async () => {
    // 完了したことは無いが既読の教材（前の答えが無いので、完了で置き換えの確認は出ない）。
    server = { isRead: true, isSaved: false };
    installApi(item.kind);
    item.render(server, false);
    expect(screen.queryByRole("button", { name: "未読に戻す" })).toBeNull();
    expect(screen.queryByRole("button", { name: "読んだ" })).toBeNull();
    await item.complete();
    expect(screen.queryByRole("button", { name: "未読に戻す" })).toBeNull();
    expect(
      calls.filter((call) => call.url === "/api/app/contents/7/read"),
    ).toEqual([]);
  });

  it("ボタンは3つの段のどれでも出る", async () => {
    server = { isRead: true, isSaved: true };
    installApi(item.kind);
    item.render(server, true);
    expect(button(UNSAVE_LABEL)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "問題へ" }));
    expect(button(UNSAVE_LABEL)).toBeDefined();
  });

  it("結果が出るまで押せず、続けて押しても1回だけ呼ぶ", async () => {
    server = { isRead: true, isSaved: false };
    installApi(item.kind);
    let release: () => void = () => undefined;
    hold = new Promise((resolve) => {
      release = resolve;
    });
    item.render(server, true);
    const save = button(SAVE_LABEL);
    fireEvent.click(save);
    fireEvent.click(save);
    await flush();
    expect((save as HTMLButtonElement).disabled).toBe(true);
    release();
    expect(
      await screen.findByRole("button", { name: UNSAVE_LABEL }),
    ).toBeDefined();
    expect(stateCalls()).toHaveLength(1);
  });

  it("500 は MSG-003（操作「保存」）を出し、ボタンは「Library に保存」のまま", async () => {
    server = { isRead: false, isSaved: false };
    installApi(item.kind);
    failWith = 500;
    item.render(server, false);
    fireEvent.click(button(SAVE_LABEL));
    expect(await screen.findByText(MSG_003_SAVE)).toBeDefined();
    expect(button(SAVE_LABEL)).toBeDefined();
  });
});
