// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Conversation, QuestionTarget } from "../src/contracts/chat";
import { ChatSheet } from "../src/screens/chat/chat-sheet";
import { CHAT_MESSAGES } from "../src/screens/chat/messages";
import { MESSAGES } from "../src/server/shared/messages";

// 16-capture の実装単位3: AI チャット（SCR-006。M06）の書き残し（O05 コマンドの候補、O06 残した、
// A08、A09。CR-031）。受け入れ基準は DD-10 TC170。

const TARGET: QuestionTarget = { kind: "article", contentId: 7 };

function conversation(target: QuestionTarget | null): Conversation {
  return {
    conversationId: 1,
    target,
    targetTitle: target === null ? null : "記事の見出し",
    startedAt: "2026-11-24T05:00:00.000+09:00",
    lastSpokenAt: "2026-11-24T05:30:00.000+09:00",
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

let fetchMock: ReturnType<typeof vi.fn>;
let captureStatus = 201;
// 残した書き残し（会話の書き残しを読む口が返す。CR-032）。
let stored: unknown[] = [];

function stub(target: QuestionTarget | null): void {
  stored = [];
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (
      method === "GET" &&
      (url === "/api/app/conversations" ||
        url.startsWith("/api/app/conversations?"))
    ) {
      return jsonResponse({
        items: [conversation(target)],
        nextCursor: null,
      });
    }
    if (method === "GET" && url === "/api/app/conversations/1") {
      return jsonResponse({ conversation: conversation(target), messages: [] });
    }
    if (method === "GET" && url === "/api/app/conversations/1/captures") {
      return jsonResponse({ items: stored });
    }
    if (method === "POST" && url === "/api/app/captures") {
      if (captureStatus !== 201) return jsonResponse({}, captureStatus);
      const body = JSON.parse(String(init?.body)) as {
        kind: string;
        text: string;
        target?: QuestionTarget;
      };
      const saved = {
        captureId: stored.length + 1,
        kind: body.kind,
        text: body.text,
        createdAt: "2026-11-24T06:00:00.000+09:00",
        contentTitle: body.target === undefined ? null : "記事の見出し",
      };
      stored.push({ ...saved, followup: null });
      return jsonResponse(saved, 201);
    }
    return jsonResponse({}, 500);
  });
  vi.stubGlobal("fetch", fetchMock);
}

const calls = (method: string, url: string) =>
  fetchMock.mock.calls.filter(
    ([input, init]) =>
      String(input) === url &&
      ((init as RequestInit | undefined)?.method ?? "GET") === method,
  );

async function open(target: QuestionTarget | null) {
  stub(target);
  render(<ChatSheet open onClose={() => {}} target={target} />);
  await screen.findByRole("option");
}

const input = () => screen.getByRole("textbox", { name: "質問" });
const type = (text: string) =>
  fireEvent.change(input(), { target: { value: text } });
const send = () =>
  fireEvent.click(screen.getByRole("button", { name: "送る" }));

beforeEach(() => {
  captureStatus = 201;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC170 AI チャットの書き残し（SCR-006-O05、O06、A08、A09。CR-031）", () => {
  it("/ を打つと /kura と /memo の候補だけが出て、打った文字に合うものだけ残り、押すと欄に入る（CR-049）", async () => {
    await open(TARGET);
    type("/");
    const list = screen.getByRole("list", { name: "コマンドの候補" });
    expect(
      within(list)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual([
      "/kura気になった物を蔵に入れる",
      "/memo読んでいる内容と一言を残す",
    ]);
    for (const old of ["/n", "/neta", "/t", "/try"]) {
      type(old);
      expect(screen.queryByRole("list", { name: "コマンドの候補" })).toBeNull();
    }
    type("/k");
    expect(
      within(screen.getByRole("list", { name: "コマンドの候補" })).getAllByRole(
        "button",
      ),
    ).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /\/kura/ }));
    expect((input() as HTMLTextAreaElement).value).toBe("/kura ");
    expect(screen.queryByRole("list", { name: "コマンドの候補" })).toBeNull();
  });

  it("/memo は質問として送らず、対象を添えて書き残しにし、「残した」の行を出して欄を空にする", async () => {
    await open(TARGET);
    type("/memo すごく分かりやすい");
    send();
    const item = await screen.findByTestId("capture-item");
    expect(item.textContent).toContain("残した（/memo・メモ）");
    expect(item.textContent).toContain("すごく分かりやすい");
    expect(item.textContent).toContain("開いていた内容: 記事の見出し");
    expect((input() as HTMLTextAreaElement).value).toBe("");
    const [[, init]] = calls("POST", "/api/app/captures");
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({
      kind: "memo",
      text: "すごく分かりやすい",
      target: TARGET,
      conversationId: 1,
    });
    expect(calls("POST", "/api/app/conversations/1/questions")).toHaveLength(0);
  });

  it("対象の無い会話の /memo は MSG-054、文の無い /try は MSG-055 を出し、送らない", async () => {
    await open(null);
    type("/memo 一言");
    send();
    expect(screen.getByRole("alert").textContent).toBe(
      CHAT_MESSAGES["MSG-054"],
    );
    type("/try");
    send();
    expect(screen.getByRole("alert").textContent).toBe(
      "/try の後に、残すことを書いてください。",
    );
    expect(calls("POST", "/api/app/captures")).toHaveLength(0);
  });

  it("/kura は対象の無い会話でも残せて、「残した（/kura・蔵）」を出す（CR-049）", async () => {
    await open(null);
    type("/kura https://example.com 面白い");
    send();
    expect((await screen.findByTestId("capture-item")).textContent).toContain(
      "残した（/kura・蔵）",
    );
    const [[, init]] = calls("POST", "/api/app/captures");
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({
      kind: "kura",
      text: "https://example.com 面白い",
      conversationId: 1,
    });
    expect(calls("POST", "/api/app/conversations/1/questions")).toHaveLength(0);
  });

  it("候補に出さない /neta も、打てば対象の無い会話でも残せる。残せなければ MSG-056 を出し、文を欄に残す", async () => {
    await open(null);
    captureStatus = 500;
    type("/neta https://example.com 面白い");
    send();
    expect((await screen.findByRole("alert")).textContent).toBe(
      CHAT_MESSAGES["MSG-056"],
    );
    expect((input() as HTMLTextAreaElement).value).toBe(
      "/neta https://example.com 面白い",
    );
    captureStatus = 201;
    send();
    expect((await screen.findByTestId("capture-item")).textContent).toContain(
      "https://example.com 面白い",
    );
  });

  it("画面の MSG の文言はサーバの MSG と同じ（BD-09 1.1）", () => {
    for (const id of ["MSG-054", "MSG-055", "MSG-056"] as const) {
      expect(CHAT_MESSAGES[id]).toBe(MESSAGES[id].text);
    }
  });
});
