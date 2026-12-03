// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EnglishStudyPage from "../src/app/(screens)/english/[contentId]/page";
import EssenceStudyPage from "../src/app/(screens)/essence/[contentId]/page";
import type { EnglishSetDetail } from "../src/contracts/english";
import type { EssenceSetDetail } from "../src/contracts/essence";
import { EnglishStudy } from "../src/screens/english/english-study";
import { EssenceStudy } from "../src/screens/essence/essence-study";

// CR-041（本人の要望 2026-12-03）の英語の学習（SCR-005）と Essence の学習（SCR-013）の直し。
// - 上の帯に一覧へ戻る操作（「一覧へ」）を置く。アプリの画面（PWA）にはブラウザの戻る操作が無いため。
// - Essence も「AI に質問」を上の帯でなく右下に固定する（英語は 09-english-ask-ai で確かめる）。
// - 英語の問題の段: 1問目では「前の問題」を出さない。最後の問題では「次の問題」の場所に「採点へ」を出し、
//   「次の問題」を出さない。最後より前では「採点へ」を出さない。
//   問題の段の下の「教材へ戻る」は出さない（段の印で戻れる。CR-041 の2回目の直し）。
// - 採点の ○△× の印をアンバー（Tailwind の設定の hud-amber）にする。

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

function englishSet(problemCount: number): EnglishSetDetail {
  return {
    contentId: 7,
    learningTheme: "現在完了形",
    targetDate: "2026-12-03",
    lessonMd: "# 現在完了形\n\n今につながることを表す。",
    problems: Array.from({ length: problemCount }, (_, i) => ({
      no: i + 1,
      kind: "quiz" as const,
      questionMd: `問い ${i + 1}`,
      answerMd: `答え ${i + 1}`,
    })),
    closingMd: null,
    reading: null,
    state: { contentId: 7, isNew: false, isRead: false, isSaved: false },
    lastAnswer: null,
  };
}

function essenceSet(graded: boolean): EssenceSetDetail {
  return {
    contentId: 9,
    unitTitle: "比較優位",
    targetDate: "2026-12-03",
    lessonMd: "読み物の本文。",
    problems: [
      {
        no: 1,
        phase: "after",
        questionMd: "説明する。",
        answerMd: "答えの例。",
      },
    ],
    closingMd: null,
    hasImage: false,
    state: { contentId: 9, isNew: false, isRead: true, isSaved: false },
    lastAnswer: {
      contentId: 9,
      answers: [{ no: 1, answer: "機会費用" }],
      completedAt: "2026-12-03T21:00:00.000+09:00",
    },
    grading: graded
      ? {
          grades: [{ no: 1, grade: "o", feedbackMd: "よい" }],
          gradedAt: "2026-12-03T21:30:00.000+09:00",
        }
      : null,
  };
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/app/english/sets/7") return json(englishSet(3));
      if (url === "/api/app/essence/sets/9") return json(essenceSet(false));
      const opened = /^\/api\/app\/contents\/(\d+)\/opened$/.exec(url);
      if (opened) {
        return json({
          contentId: Number(opened[1]),
          isNew: false,
          isRead: false,
          isSaved: false,
          savedAt: null,
        });
      }
      throw new Error(`呼ばない API: ${url}`);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const button = (name: string) => screen.queryByRole("button", { name });

describe("上の帯の一覧へ戻る操作（SCR-005、SCR-013。CR-041）", () => {
  it.each([
    ["英語", EnglishStudyPage, "7", "/english"],
    ["Essence", EssenceStudyPage, "9", "/essence"],
  ] as const)(
    "%s の学習の上の帯に「一覧へ」があり、一覧の道へのリンクである",
    async (_, Page, contentId, listPath) => {
      render(await Page({ params: Promise.resolve({ contentId }) }));
      await screen.findByRole("region", { name: "教材の段" });
      const header = screen.getByRole("banner");
      const back = within(header).getByRole("link", { name: /一覧へ/ });
      expect(back.getAttribute("href")).toBe(listPath);
    },
  );

  it.each([
    ["英語", EnglishStudyPage, "/english"],
    ["Essence", EssenceStudyPage, "/essence"],
  ] as const)(
    "%s の学習の道で内容ID が正しくないときも「一覧へ」を出す",
    async (_, Page, listPath) => {
      render(await Page({ params: Promise.resolve({ contentId: "x" }) }));
      const back = within(screen.getByRole("banner")).getByRole("link", {
        name: /一覧へ/,
      });
      expect(back.getAttribute("href")).toBe(listPath);
    },
  );

  it("Essence の「AI に質問」は上の帯でなく画面の右下に固定して出す", async () => {
    render(
      await EssenceStudyPage({ params: Promise.resolve({ contentId: "9" }) }),
    );
    await screen.findByRole("region", { name: "教材の段" });
    const ask = screen.getByRole("button", { name: "AI に質問" });
    expect(ask.closest("header")).toBeNull();
    expect(ask.className).toContain("fixed");
  });
});

describe("英語の問題の段の「前の問題」「次の問題」「採点へ」（SCR-005。CR-041）", () => {
  it("3問: 1問目は「次の問題」だけ、2問目は「前の問題」と「次の問題」、3問目は「前の問題」と「採点へ」", () => {
    render(<EnglishStudy set={englishSet(3)} />);
    fireEvent.click(screen.getByRole("button", { name: "問題へ" }));

    expect(button("前の問題")).toBeNull();
    expect(button("次の問題")).not.toBeNull();
    expect(button("採点へ")).toBeNull();
    expect(button("教材へ戻る")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "次の問題" }));
    expect(button("前の問題")).not.toBeNull();
    expect(button("次の問題")).not.toBeNull();
    expect(button("採点へ")).toBeNull();
    expect(button("教材へ戻る")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "次の問題" }));
    expect(button("前の問題")).not.toBeNull();
    expect(button("次の問題")).toBeNull();
    expect(button("採点へ")).not.toBeNull();
    expect(button("教材へ戻る")).toBeNull();
  });

  it("「採点へ」は「次の問題」と同じ並び（前の問題の右）に出し、押すと採点の段へ進む", () => {
    render(<EnglishStudy set={englishSet(2)} />);
    fireEvent.click(screen.getByRole("button", { name: "問題へ" }));
    const nextRow = screen.getByRole("button", { name: "次の問題" })
      .parentElement as HTMLElement;
    fireEvent.click(screen.getByRole("button", { name: "次の問題" }));
    const grade = screen.getByRole("button", { name: "採点へ" });
    expect(grade.parentElement).toBe(nextRow);
    expect(
      within(nextRow).getByRole("button", { name: "前の問題" }),
    ).toBeTruthy();
    fireEvent.click(grade);
    expect(screen.getByRole("region", { name: "採点の段" })).toBeTruthy();
  });

  it("1問だけのときは、1問目で「前の問題」も「次の問題」も出さず、「採点へ」を出す", () => {
    render(<EnglishStudy set={englishSet(1)} />);
    fireEvent.click(screen.getByRole("button", { name: "問題へ" }));
    expect(button("前の問題")).toBeNull();
    expect(button("次の問題")).toBeNull();
    expect(button("採点へ")).not.toBeNull();
    expect(button("教材へ戻る")).toBeNull();
  });
});

describe("採点の ○△× の印の色（SCR-005-O06、SCR-013-O07。CR-041）", () => {
  it("英語の採点の段の ○△× のボタンはアンバーの文字で、選んだ印は枠もアンバーにする", () => {
    render(<EnglishStudy set={englishSet(1)} />);
    fireEvent.click(screen.getByRole("button", { name: "問題へ" }));
    fireEvent.click(screen.getByRole("button", { name: "採点へ" }));
    const group = screen.getByRole("group", { name: "問題 1 の採点" });
    for (const mark of ["○", "△", "×"]) {
      const markButton = within(group).getByRole("button", { name: mark });
      expect(markButton.className).toContain("text-hud-amber");
      expect(markButton.className).toContain("aria-pressed:border-hud-amber");
      expect(markButton.className).not.toContain("text-white");
    }
  });

  it("Essence の返った採点の ○△× はアンバーの文字で出す", () => {
    render(<EssenceStudy set={essenceSet(true)} />);
    fireEvent.click(screen.getByRole("button", { name: "採点を見る" }));
    const graded = screen.getByRole("region", { name: "問題 1 の採点" });
    const mark = within(graded).getByText("○");
    expect(mark.className).toContain("text-hud-amber");
  });
});

// CR-041 の2回目の直し（2026-12-03 本人が画面を見て）。DD-10 TC191、TC192 は「保存」と「未読に戻す」を
// 置かないことを確かめる形に替えた。
describe("TC191、TC192 学習の画面に「保存」と「未読に戻す」を置かない（CR-041）", () => {
  it.each([
    [
      "英語",
      () => render(<EnglishStudy set={englishSet(1)} />),
      ["① 教材", "② 問題", "③ 採点"],
    ],
    [
      "Essence",
      () => render(<EssenceStudy set={essenceSet(true)} />),
      ["① 教材", "② 問題", "③ 採点"],
    ],
  ] as const)(
    "%s の学習のどの段にも、保存と未読に戻すのボタンが無く、内容の状態の API を呼ばない",
    (_, show, stages) => {
      show();
      for (const name of stages) {
        fireEvent.click(screen.getByRole("button", { name }));
        for (const label of [
          "Library に保存",
          "Library から外す",
          "保存",
          "保存を外す",
          "未読に戻す",
          "読んだ",
        ]) {
          expect(button(label)).toBeNull();
        }
      }
      expect(screen.queryByText(/Library/)).toBeNull();
      expect(
        vi
          .mocked(fetch)
          .mock.calls.filter(([url]) =>
            String(url).startsWith("/api/app/contents/"),
          ),
      ).toEqual([]);
    },
  );
});

describe("段の印とボタンの枠（CR-041 の2回目の直し）", () => {
  it("英語の段の印は押せるボタンで、今の段は aria-pressed。ボタンと答えの欄の枠はアンバー", () => {
    render(<EnglishStudy set={englishSet(2)} />);
    const marks = within(screen.getByRole("list", { name: "今の段" }));
    const material = marks.getByRole("button", { name: "① 教材" });
    expect(material.getAttribute("aria-pressed")).toBe("true");
    expect(material.className).toContain("border-hud-amber");
    expect(screen.getByRole("button", { name: "問題へ" }).className).toContain(
      "border-hud-amber",
    );
    fireEvent.click(marks.getByRole("button", { name: "② 問題" }));
    expect(
      marks
        .getByRole("button", { name: "② 問題" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen.getByRole("button", { name: "次の問題" }).className,
    ).toContain("border-hud-amber");
  });

  it("Essence の採点の段の印は、完了したことの無い教材では押せない", () => {
    const set = essenceSet(false);
    render(<EssenceStudy set={{ ...set, lastAnswer: null }} />);
    const marks = within(screen.getByRole("list", { name: "今の段" }));
    expect(
      (marks.getByRole("button", { name: "③ 採点" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(marks.getByRole("button", { name: "② 問題" }));
    expect(screen.getByRole("region", { name: "問題の段" })).toBeTruthy();
    // 問題の段の下に「教材へ戻る」は無く、段の印で教材の段へ戻れる。
    expect(button("教材へ戻る")).toBeNull();
    fireEvent.click(marks.getByRole("button", { name: "① 教材" }));
    expect(screen.getByRole("region", { name: "教材の段" })).toBeTruthy();
  });

  it("Essence の完了したことのある教材では、採点の段の印で採点の段へ移れる", () => {
    render(<EssenceStudy set={essenceSet(true)} />);
    const marks = within(screen.getByRole("list", { name: "今の段" }));
    fireEvent.click(marks.getByRole("button", { name: "③ 採点" }));
    expect(screen.getByRole("region", { name: "採点の段" })).toBeTruthy();
  });
});

describe("読む教材の押し方の案内の文（SCR-005-O04。CR-041）", () => {
  it("案内の文を出さず、語を押すと意味が、文を押すと和訳が出る動きは残る", () => {
    const set = englishSet(1);
    render(
      <EnglishStudy
        set={{
          ...set,
          reading: {
            date: "2026-12-03",
            format: "story",
            title: "A Morning Walk",
            scene: "park",
            summary: "朝の散歩",
            paragraphs: [
              {
                sentences: [
                  {
                    en: "I walk in the park.",
                    ja: "私は公園を歩く。",
                    notes: [{ text: "walk", kind: "word", ja: "歩く" }],
                  },
                  { en: "It is sunny.", ja: "晴れている。", notes: [] },
                ],
              },
            ],
          },
        }}
      />,
    );
    const reading = screen.getByRole("region", { name: "読む教材" });
    expect(reading.textContent).not.toContain("色の付いた語を押すと");
    expect(reading.textContent).not.toContain("その文の和訳が出ます");
    fireEvent.click(within(reading).getByText("walk"));
    expect(screen.getByRole("tooltip").textContent).toContain("歩く");
    fireEvent.click(within(reading).getByText("It is sunny."));
    expect(screen.getByRole("note").textContent).toContain("晴れている。");
  });
});
