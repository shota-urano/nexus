// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EssenceSetDetail } from "../src/contracts/essence";
import { EssenceListScreen } from "../src/screens/essence/essence-list-screen";
import { EssenceStudy } from "../src/screens/essence/essence-study";
import { ESSENCE_MESSAGES } from "../src/screens/essence/messages";
import { FeatureCards } from "../src/screens/home/feature-cards";
import { FEATURES } from "../src/screens/home/features";
import { HOME_MESSAGES } from "../src/screens/home/messages";
import { MESSAGES } from "../src/server/shared/messages";
import type { HomeWithResearch } from "./fixtures/home";

// 15-essence の実装単位4〜5: 本質の一覧 SCR-012 と本質の学習 SCR-013（M35、M08）と、ホームの本質の
// セグメントとカード（M02）。受け入れ基準は DD-10 TC164、TC165（CR-026）。

const LESSON =
  "**行動経済学×経済学｜第1期 第4週 1日目**\n\n**今日の問い**: いちばんよいものを選ぶべきでしょうか。\n\n読み物の本文。";

function v1(): EssenceSetDetail {
  return {
    contentId: 9,
    unitTitle: "教養 W04_D01: 合理的選択モデルと限定合理性",
    targetDate: "2026-12-01",
    lessonMd: LESSON,
    problems: [
      { no: 1, phase: "after", questionMd: "何を数えますか。", answerMd: null },
    ],
    closingMd: "どこまでなら十分かを決めてみてください。",
    hasImage: true,
    state: { contentId: 9, isNew: false, isRead: false, isSaved: false },
    lastAnswer: null,
    grading: null,
  };
}

function completed(graded: boolean): EssenceSetDetail {
  return {
    ...v1(),
    problems: [
      {
        no: 1,
        phase: "after",
        questionMd: "何を数えますか。",
        answerMd: "**○ の答えの例**: 数えて比べる。",
      },
    ],
    state: { contentId: 9, isNew: false, isRead: true, isSaved: false },
    lastAnswer: {
      contentId: 9,
      answers: [{ no: 1, answer: "雨の日を数える" }],
      completedAt: "2026-12-01T21:00:00.000+09:00",
    },
    grading: graded
      ? {
          grades: [{ no: 1, grade: "d", feedbackMd: "晴れの日も数えると ○" }],
          gradedAt: "2026-12-01T21:30:00.000+09:00",
        }
      : null,
  };
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(() => {
    throw new Error("API を呼んではいけない");
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC164 本質の学習 SCR-013（BD-03 SCR-013、RD-03 R27〜R29）", () => {
  it("4コマの画像を今日の問いの段落の後に置き、問題の段の前は答えの例を出さない", () => {
    render(<EssenceStudy set={v1()} />);
    const material = screen.getByRole("region", { name: "教材の段" });
    const image = within(material).getByRole("img", {
      name: "今日の場面の4コマ",
    });
    expect(image.getAttribute("src")).toBe("/api/app/essence/sets/9/image");
    // 画像の前に今日の問い、後に読み物の本文がある。
    const text = material.textContent ?? "";
    expect(text.indexOf("今日の問い")).toBeGreaterThanOrEqual(0);
    const html = material.innerHTML;
    expect(html.indexOf("今日の問い")).toBeLessThan(html.indexOf("<img"));
    expect(html.indexOf("<img")).toBeLessThan(html.indexOf("読み物の本文"));
    expect(screen.queryByText(/答えの例/)).toBeNull();
  });

  it("4コマの無い日は画像を出さず、読み込めなければ画像の場所を消す", () => {
    const { unmount } = render(
      <EssenceStudy set={{ ...v1(), hasImage: false }} />,
    );
    expect(screen.queryByRole("img")).toBeNull();
    unmount();
    render(<EssenceStudy set={v1()} />);
    fireEvent.error(screen.getByRole("img", { name: "今日の場面の4コマ" }));
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("○△× を付けずに完了でき、採点の段で答えの例と「採点待ち」を出す（R27、R28）", async () => {
    fetchMock.mockImplementation(
      async (url: string, init: RequestInit | undefined) => {
        if (init?.method === "PUT") {
          const body = JSON.parse(String(init.body)) as {
            answers: { no: number; answer: string }[];
          };
          expect(body).toEqual({
            answers: [{ no: 1, answer: "雨の日を数える" }],
          });
          return Response.json({
            contentId: 9,
            answers: body.answers,
            completedAt: "2026-12-01T21:00:00.000+09:00",
          });
        }
        expect(url).toBe("/api/app/essence/sets/9");
        return Response.json(completed(false));
      },
    );
    render(<EssenceStudy set={v1()} />);
    fireEvent.click(screen.getByRole("button", { name: "問題へ" }));
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("button", { name: "○" })).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "問題 1 の答え" }), {
      target: { value: "雨の日を数える" },
    });
    fireEvent.click(screen.getByRole("button", { name: "完了" }));
    const grading = await screen.findByRole("region", { name: "採点の段" });
    expect(within(grading).getByText(/採点待ち/)).toBeDefined();
    expect(within(grading).getByText("答えの例と観点")).toBeDefined();
    expect(
      within(grading).getByText(/あなたの答え: 雨の日を数える/),
    ).toBeDefined();
  });

  it("返った採点（○△× と返しの文）を採点の段に出し、やり直しの完了は確かめてから置き換える（R28、R29）", () => {
    render(<EssenceStudy set={completed(true)} />);
    fireEvent.click(screen.getByRole("button", { name: "採点を見る" }));
    const grading = screen.getByRole("region", { name: "問題 1 の採点" });
    expect(within(grading).getByText("△")).toBeDefined();
    expect(within(grading).getByText("晴れの日も数えると ○")).toBeDefined();
    expect(screen.queryByText(/採点待ち/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "教材へ戻る" }));
    fireEvent.click(screen.getByRole("button", { name: "やり直す" }));
    expect(
      (
        screen.getByRole("textbox", {
          name: "問題 1 の答え",
        }) as HTMLTextAreaElement
      ).value,
    ).toBe("雨の日を数える");
    fireEvent.click(screen.getByRole("button", { name: "完了" }));
    expect(screen.getByText(ESSENCE_MESSAGES["MSG-006"])).toBeDefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("残せなければ MSG-007 を出し、答えを画面に残す", async () => {
    fetchMock.mockImplementation(async () => new Response("", { status: 500 }));
    render(<EssenceStudy set={v1()} />);
    fireEvent.click(screen.getByRole("button", { name: "問題へ" }));
    fireEvent.change(screen.getByRole("textbox", { name: "問題 1 の答え" }), {
      target: { value: "答え" },
    });
    fireEvent.click(screen.getByRole("button", { name: "完了" }));
    expect(await screen.findByText(ESSENCE_MESSAGES["MSG-007"])).toBeDefined();
    expect(
      (
        screen.getByRole("textbox", {
          name: "問題 1 の答え",
        }) as HTMLTextAreaElement
      ).value,
    ).toBe("答え");
  });
});

describe("TC164 本質の一覧 SCR-012（BD-03 SCR-012）", () => {
  it("日付、単元の名前、完了・採点済み・新着のタグを出し、行は /essence/{contentId} へ移る", async () => {
    fetchMock.mockImplementation(async () =>
      Response.json({
        items: [
          {
            contentId: 9,
            unitTitle: "教養 W04_D01: 合理的選択モデルと限定合理性",
            targetDate: "2026-12-01",
            receivedAt: "2026-12-01T05:30:00.000+09:00",
            isNew: false,
            isRead: true,
            isSaved: false,
            isCompleted: true,
            isGraded: true,
          },
          {
            contentId: 8,
            unitTitle: "教養 W03_D05: 復習・統合",
            targetDate: "2026-11-30",
            receivedAt: "2026-11-30T05:30:00.000+09:00",
            isNew: true,
            isRead: false,
            isSaved: false,
            isCompleted: false,
            isGraded: false,
          },
        ],
        nextCursor: null,
      }),
    );
    render(<EssenceListScreen />);
    const first = await screen.findByRole("link", {
      name: /合理的選択モデル/,
    });
    expect(first.getAttribute("href")).toBe("/essence/9");
    expect(within(first).getByText("完了")).toBeDefined();
    expect(within(first).getByText("採点済み")).toBeDefined();
    const second = screen.getByRole("link", { name: /復習・統合/ });
    expect(within(second).getByText("新着")).toBeDefined();
    expect(within(second).queryByText("完了")).toBeNull();
  });

  it("0件なら MSG-051 を出す", async () => {
    fetchMock.mockImplementation(async () =>
      Response.json({ items: [], nextCursor: null }),
    );
    render(<EssenceListScreen />);
    expect(await screen.findByText(ESSENCE_MESSAGES["MSG-051"])).toBeDefined();
  });

  it("画面の MSG の文言はサーバの MSG と同じ（BD-09 1.1）", () => {
    for (const [id, text] of Object.entries(ESSENCE_MESSAGES)) {
      expect(MESSAGES[id as keyof typeof MESSAGES].text, id).toBe(text);
    }
    expect(HOME_MESSAGES["MSG-052"]).toBe(MESSAGES["MSG-052"].text);
  });
});

describe("TC165 ホームの本質（SCR-001-O01、O09、O11。CR-026）", () => {
  const HOME: HomeWithResearch = {
    newCount: 0,
    unreadCount: 0,
    learning: null,
    ai: { writingCount: 0, hasFailure: false },
    picks: [],
    notices: ["MSG-052"],
    research: { unreadCount: 0 },
    essence: {
      contentId: 9,
      unitTitle: "教養 W04_D01: 合理的選択モデルと限定合理性",
      isCompleted: true,
      isGraded: false,
    },
  };

  it("HUD の機能は9つ（CR-038 で Thinking を足した）で、本質は English の次。本質のカードは /essence へ移り、単元の名前と採点待ちと未着を出す", () => {
    expect(FEATURES).toHaveLength(9);
    expect(FEATURES.map((feature) => feature.key).slice(0, 3)).toEqual([
      "news",
      "english",
      "essence",
    ]);
    const essence = FEATURES[2];
    expect(essence.name).toBe("Essence");
    expect(essence.href).toBe("/essence");
    render(
      <FeatureCards
        features={FEATURES}
        selected={2}
        home={HOME}
        narrow={false}
        reduceMotion={true}
        onPick={() => {}}
        onOpenChat={() => {}}
        onOpen={() => {}}
      />,
    );
    const card = screen.getByTestId("card-essence");
    expect(
      within(card).getByText(
        "教養 W04_D01: 合理的選択モデルと限定合理性（採点待ち）",
      ),
    ).toBeDefined();
    expect(within(card).getByText(HOME_MESSAGES["MSG-052"])).toBeDefined();
  });
});
