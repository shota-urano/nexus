// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type EssenceSetDetail,
  splitLessonAtDivider,
} from "../src/contracts/essence";
import { FloatingAskAiButton } from "../src/screens/chat/floating-ask-ai-button";
import { EssenceStudy } from "../src/screens/essence/essence-study";

// CR-042: 先に答える問題（`phase: "before"`）を教材の段の題材のすぐ下に出し、答えて「答えて続きを読む」を
// 押すまで、区切りの行（`## 問1に答えたあとで読む`）から下を出さない。受け入れ基準は DD-10 TC210。

const DIVIDER = "## 問1に答えたあとで読む";
const LESSON = `**今日の題材**: 部長は見送った。\n\n**先に考えてください**: すぐ下の問1に答えると、続きが出ます。\n\n${DIVIDER}\n\n損失回避という考え方がある。\n\n## この説明の限界\n\n- 限界の文。`;

function v2(): EssenceSetDetail {
  return {
    contentId: 12,
    unitTitle: "Essence L001: 部長はなぜ断るのか",
    targetDate: "2026-12-04",
    lessonMd: LESSON,
    problems: [
      {
        no: 1,
        phase: "before",
        questionMd: "## 問1 先に考える\n\n見送った理由を2つ。",
        answerMd: null,
      },
      {
        no: 2,
        phase: "after",
        questionMd: "## 問2 見直す\n\n問1を見直す。",
        answerMd: null,
      },
      {
        no: 3,
        phase: "after",
        questionMd: "## 問3 別の場面\n\nXの1行目。",
        answerMd: null,
      },
    ],
    closingMd: null,
    hasImage: false,
    state: { contentId: 12, isNew: false, isRead: false, isSaved: false },
    lastAnswer: null,
    grading: null,
  };
}

function completedV2(): EssenceSetDetail {
  return {
    ...v2(),
    problems: v2().problems.map((item) => ({
      ...item,
      answerMd: `答えの例${item.no}`,
    })),
    state: { contentId: 12, isNew: false, isRead: true, isSaved: false },
    lastAnswer: {
      contentId: 12,
      answers: [
        { no: 1, answer: "手間が心配" },
        { no: 2, answer: "どちらとも言える" },
        { no: 3, answer: "" },
      ],
      completedAt: "2026-12-04T21:00:00.000+09:00",
    },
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

describe("splitLessonAtDivider（CR-042）", () => {
  it("行の全体が区切りの行のところで、題材と区切りの行から下に分ける", () => {
    expect(splitLessonAtDivider(LESSON)).toEqual({
      head: LESSON.slice(0, LESSON.indexOf(DIVIDER)),
      rest: LESSON.slice(LESSON.indexOf(DIVIDER)),
    });
    expect(splitLessonAtDivider(`${DIVIDER}\n本文`)).toEqual({
      head: "",
      rest: `${DIVIDER}\n本文`,
    });
    expect(splitLessonAtDivider("区切りの無い本文")).toBeNull();
    expect(splitLessonAtDivider(`前 ${DIVIDER}\n本文`)).toBeNull();
    expect(splitLessonAtDivider(`### 問1に答えたあとで読む\n本文`)).toBeNull();
  });
});

describe("TC210 教材の中で先に答える問題（BD-03 SCR-013。CR-042）", () => {
  it("答える前は、題材と問1と答えの欄を出し、区切りから下と「問題へ」と問題の段を出さない", () => {
    render(<EssenceStudy set={v2()} />);
    const material = screen.getByRole("region", { name: "教材の段" });
    expect(within(material).getByText(/部長は見送った/)).toBeDefined();
    const before = within(material).getByRole("region", {
      name: "先に考える問題",
    });
    expect(within(before).getByText("見送った理由を2つ。")).toBeDefined();
    expect(
      within(before).getByRole("textbox", { name: "問題 1 の答え" }),
    ).toBeDefined();
    // 題材のすぐ下に問1がある（区切りから下はまだ無い）。
    expect(material.textContent).not.toContain("問1に答えたあとで読む");
    expect(material.textContent).not.toContain("損失回避");
    expect(material.textContent).not.toContain("この説明の限界");
    expect(screen.queryByRole("button", { name: "問題へ" })).toBeNull();
    expect(
      (screen.getByRole("button", { name: "② 問題" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.queryByText(/問2/)).toBeNull();
  });

  it("答えが空か空白だけのあいだは「答えて続きを読む」を押せず、書くと押せて、押すと続きを出し答えを読むだけにする", () => {
    render(<EssenceStudy set={v2()} />);
    const go = screen.getByRole("button", {
      name: "答えて続きを読む",
    }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    const field = screen.getByRole("textbox", { name: "問題 1 の答え" });
    fireEvent.change(field, { target: { value: "   " } });
    expect(go.disabled).toBe(true);
    fireEvent.change(field, { target: { value: "手間が心配" } });
    expect(go.disabled).toBe(false);
    fireEvent.click(go);

    const material = screen.getByRole("region", { name: "教材の段" });
    expect(within(material).getByText("問1に答えたあとで読む")).toBeDefined();
    expect(within(material).getByText(/損失回避/)).toBeDefined();
    // 答えは読むだけ。欄も押す所も無くなる。
    expect(screen.queryByRole("textbox", { name: "問題 1 の答え" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "答えて続きを読む" }),
    ).toBeNull();
    expect(
      within(screen.getByLabelText("問題 1 のあなたの答え")).getByText(
        "手間が心配",
      ),
    ).toBeDefined();
    // 題材 → 問1 → 区切りから下 の順。
    const html = material.innerHTML;
    expect(html.indexOf("部長は見送った")).toBeLessThan(
      html.indexOf("見送った理由を2つ"),
    );
    expect(html.indexOf("見送った理由を2つ")).toBeLessThan(
      html.indexOf("損失回避"),
    );
    expect(
      (screen.getByRole("button", { name: "② 問題" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  it("問題の段には先に答える問題を出さず、完了で全部の問題の答えを一度に送る", async () => {
    let sent: unknown = null;
    fetchMock.mockImplementation(
      async (_url: string, init: RequestInit | undefined) => {
        if (init?.method === "PUT") {
          sent = JSON.parse(String(init.body));
          return Response.json({
            contentId: 12,
            answers: (sent as { answers: unknown[] }).answers,
            completedAt: "2026-12-04T21:00:00.000+09:00",
          });
        }
        return Response.json(completedV2());
      },
    );
    render(<EssenceStudy set={v2()} />);
    fireEvent.change(screen.getByRole("textbox", { name: "問題 1 の答え" }), {
      target: { value: "手間が心配" },
    });
    fireEvent.click(screen.getByRole("button", { name: "答えて続きを読む" }));
    fireEvent.click(screen.getByRole("button", { name: "問題へ" }));

    const questions = screen.getByRole("region", { name: "問題の段" });
    expect(within(questions).getByText("残りの問題 1 / 2")).toBeDefined();
    expect(within(questions).getByText("問1を見直す。")).toBeDefined();
    expect(within(questions).queryByText("見送った理由を2つ。")).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "問題 2 の答え" }), {
      target: { value: "どちらとも言える" },
    });
    fireEvent.click(screen.getByRole("button", { name: "次の問題" }));
    expect(within(questions).getByText("Xの1行目。")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "完了" }));

    await screen.findByRole("region", { name: "採点の段" });
    expect(sent).toEqual({
      answers: [
        { no: 1, answer: "手間が心配" },
        { no: 2, answer: "どちらとも言える" },
        { no: 3, answer: "" },
      ],
    });
    // 採点の段には3問とも出し、答えの例を出す。
    const grading = screen.getByRole("region", { name: "採点の段" });
    expect(within(grading).getByText("見送った理由を2つ。")).toBeDefined();
    expect(within(grading).getAllByText("答えの例と観点")).toHaveLength(3);
  });

  it("完了したことのある教材は、区切りから下をはじめから出し、問1の答えは読むだけにする。やり直しても同じ", () => {
    render(<EssenceStudy set={completedV2()} />);
    const material = screen.getByRole("region", { name: "教材の段" });
    expect(within(material).getByText(/損失回避/)).toBeDefined();
    expect(screen.queryByRole("textbox", { name: "問題 1 の答え" })).toBeNull();
    expect(
      within(screen.getByLabelText("問題 1 のあなたの答え")).getByText(
        "手間が心配",
      ),
    ).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "やり直す" }));
    const questions = screen.getByRole("region", { name: "問題の段" });
    expect(
      (
        within(questions).getByRole("textbox", {
          name: "問題 2 の答え",
        }) as HTMLTextAreaElement
      ).value,
    ).toBe("どちらとも言える");
    fireEvent.click(screen.getByRole("button", { name: "① 教材" }));
    expect(screen.getByText(/損失回避/)).toBeDefined();
    expect(screen.queryByRole("textbox", { name: "問題 1 の答え" })).toBeNull();
  });

  it("先に答える問題が無いセットは、区切りの行があっても今までどおり教材を全部出し、問題の段に全部の問題を出す", () => {
    const set: EssenceSetDetail = {
      ...v2(),
      problems: v2().problems.map((item) => ({
        ...item,
        phase: "after" as const,
      })),
    };
    render(<EssenceStudy set={set} />);
    expect(screen.getByText(/損失回避/)).toBeDefined();
    expect(screen.queryByRole("region", { name: "先に考える問題" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "問題へ" }));
    expect(screen.getByText("問題 1 / 3")).toBeDefined();
    expect(screen.getByText("見送った理由を2つ。")).toBeDefined();
  });
});

describe("右下に固定した「AI に質問」と答えの欄（CR-042）", () => {
  it("答えの欄に入っている間は出さず、欄から出るとまた出す。ボタンに入っても消えない", async () => {
    const onClick = vi.fn();
    render(
      <>
        <EssenceStudy set={v2()} />
        <FloatingAskAiButton onClick={onClick} />
      </>,
    );
    const ask = () => screen.queryByRole("button", { name: "AI に質問" });
    expect(ask()).not.toBeNull();
    const field = screen.getByRole("textbox", { name: "問題 1 の答え" });
    field.focus();
    await waitFor(() => expect(ask()).toBeNull());
    field.blur();
    await waitFor(() => expect(ask()).not.toBeNull());
    // 欄でない所（ボタン）に入っても出したまま。
    (ask() as HTMLButtonElement).focus();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(ask()).not.toBeNull();
    fireEvent.click(ask() as HTMLButtonElement);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
