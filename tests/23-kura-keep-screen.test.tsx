// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KuraKeepButton } from "../src/screens/kura/keep-button";
import { KURA_MESSAGES } from "../src/screens/kura/messages";
import { formatMessage } from "../src/server/shared/messages";
import { compiledGlobals, smallPressables } from "./fixtures/tap-size";

// 16-capture の 11章（CR-050）: 記事を蔵に入れるアイコンと一言の欄。受け入れ基準は DD-10 TC241。
// 本物の記事と週報の画面での見え方と、サーバとのやり取りは、起動した NEXUS を操作して別に確かめる。

// 消える動きは本物の時計で進み、偽の時計では終わらないので、すぐに消えるものに替える。
vi.mock("motion/react", async () => {
  const { createElement } = await import("react");
  const plain = (tag: string) => (props: Record<string, unknown>) =>
    createElement(tag, {
      ...props,
      initial: undefined,
      animate: undefined,
      exit: undefined,
    });
  return {
    AnimatePresence: ({ children }: { children: unknown }) => children,
    motion: { section: plain("section"), div: plain("div") },
  };
});

type Call = { method: string; path: string; body: unknown };

let calls: Call[];
let kept: boolean;
let notes: string[];
// 次の書き込みの返し方。
let answer: "ok" | "fail" | "offline" | "wait";
let release: (() => void) | null;

const state = () => ({
  contentId: 5,
  isKept: kept,
  notes: notes.map((text, i) => ({
    noteId: i + 1,
    text,
    createdAt: "2026-12-28T09:00:00.000+09:00",
  })),
});

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  kept = false;
  notes = [];
  answer = "ok";
  release = null;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      if (method === "GET") return Response.json(state());
      calls.push({ method, path, body });
      if (answer === "offline") throw new TypeError("Failed to fetch");
      if (answer === "fail") return new Response("{}", { status: 500 });
      if (answer === "wait") {
        await new Promise<void>((resolve) => (release = resolve));
        if ((answer as string) === "fail")
          return new Response("{}", { status: 500 });
      }
      if (method === "PUT") kept = body.isKept;
      else {
        kept = true;
        notes.push(body.text);
      }
      return Response.json(state(), { status: method === "PUT" ? 200 : 201 });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const icon = () => screen.getByRole("button", { name: /^蔵に/ });
const isColored = () => icon().className.includes("text-hud-amber");
const field = () => screen.queryByLabelText("一言") as HTMLInputElement | null;

async function open() {
  render(<KuraKeepButton contentId={5} />);
  await settle();
}
async function press() {
  fireEvent.click(icon());
  await settle();
}
async function sendNote(text: string) {
  fireEvent.change(field()!, { target: { value: text } });
  fireEvent.submit(field()!.closest("form")!);
  await settle();
}

describe("TC241 記事を蔵に入れるアイコン", () => {
  it("押した瞬間に色が付き、終わるまでは「入れています」、終わったら「入れました」と出す", async () => {
    answer = "wait";
    await open();
    expect(isColored()).toBe(false);
    await press();
    expect(isColored()).toBe(true);
    expect(screen.getByRole("status").textContent).toBe("蔵に入れています…");
    release?.();
    await settle();
    expect(screen.getByRole("status").textContent).toBe("蔵に入れました");
    expect(field()?.placeholder).toBe("どこが気になった？");
    // 端末のキーボードを勝手に出さない。
    expect(document.activeElement).not.toBe(field());
    expect(calls).toEqual([
      {
        method: "PUT",
        path: "/api/app/contents/5/kura",
        body: { isKept: true },
      },
    ]);
  });

  it("何もしなければ数秒で消え、色は残る", async () => {
    await open();
    await press();
    await settle(5000);
    expect(field()).not.toBeNull();
    await settle(2000);
    expect(field()).toBeNull();
    expect(isColored()).toBe(true);
  });

  it("欄に入っている間と、書いた文がある間は消えない", async () => {
    await open();
    await press();
    act(() => field()!.focus());
    await settle(30_000);
    expect(field()).not.toBeNull();
    fireEvent.change(field()!, { target: { value: "途中" } });
    act(() => field()!.blur());
    await settle(30_000);
    fireEvent.click(document.body);
    expect(field()?.value).toBe("途中");
    fireEvent.change(field()!, { target: { value: "" } });
    await settle(7000);
    expect(field()).toBeNull();
  });

  it("一言を原文のまま送り、「一言を付けました」と出して消える", async () => {
    await open();
    await press();
    await sendNote(" ここの図 ");
    expect(calls.at(-1)).toEqual({
      method: "POST",
      path: "/api/app/contents/5/kura/notes",
      body: { text: " ここの図 " },
    });
    expect(screen.getByRole("status").textContent).toBe("一言を付けました");
    await settle(4000);
    expect(field()).toBeNull();
  });

  it("続けて2回押しても、入れるのは1回だけ", async () => {
    answer = "wait";
    await open();
    fireEvent.click(icon());
    fireEvent.click(icon());
    release?.();
    await settle();
    fireEvent.click(icon());
    await settle();
    expect(calls).toHaveLength(1);
    expect(field()).not.toBeNull();
  });

  it("前に入れた物は、開いたときから色が付き、押すと前の一言と欄が出て、後から足せる", async () => {
    kept = true;
    notes = ["前の一言"];
    await open();
    expect(isColored()).toBe(true);
    await press();
    expect(calls).toEqual([]);
    expect(screen.getByText("前の一言")).toBeTruthy();
    await settle(30_000);
    await sendNote("後から");
    expect(notes).toEqual(["前の一言", "後から"]);
  });

  it("自分で開いた欄は、外を押すか Escape で閉じる", async () => {
    kept = true;
    await open();
    await press();
    fireEvent.click(document.body);
    await settle(1000);
    expect(field()).toBeNull();
    await press();
    fireEvent.keyDown(field()!, { key: "Escape" });
    await settle(1000);
    expect(field()).toBeNull();
  });

  it("同じ欄から取り消せて、色が戻る", async () => {
    await open();
    await press();
    fireEvent.click(screen.getByRole("button", { name: "取り消す" }));
    await settle(1000);
    expect(calls.at(-1)?.body).toEqual({ isKept: false });
    expect(isColored()).toBe(false);
    expect(field()).toBeNull();
  });

  it.each(["fail", "offline"] as const)(
    "入れるのに失敗したら（%s）、色と欄を戻し、失敗したと出し続ける",
    async (how) => {
      answer = how;
      await open();
      await press();
      await settle(20_000);
      expect(isColored()).toBe(false);
      expect(field()).toBeNull();
      expect(screen.queryByText("蔵に入れました")).toBeNull();
      expect(screen.getByRole("alert").textContent).toContain(
        KURA_MESSAGES["MSG-084"],
      );
      answer = "ok";
      await press();
      await settle(1000);
      expect(isColored()).toBe(true);
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );

  it("送っている間に書き始めた文は、入れるのに失敗しても消えない", async () => {
    answer = "wait";
    await open();
    await press();
    fireEvent.change(field()!, { target: { value: "書きかけ" } });
    // 待たせていた返事を失敗にする。
    answer = "fail";
    release?.();
    await settle();
    expect(isColored()).toBe(false);
    expect(field()?.value).toBe("書きかけ");
    expect(screen.getByRole("status").textContent).toBe(
      "まだ蔵に入っていません",
    );
  });

  it("一言と取り消しの失敗は欄の中に出し、文も色も残す", async () => {
    await open();
    await press();
    answer = "fail";
    await sendNote("残る文");
    expect(screen.getByRole("alert").textContent).toBe(
      KURA_MESSAGES["MSG-086"],
    );
    expect(field()?.value).toBe("残る文");
    fireEvent.click(screen.getByRole("button", { name: "取り消す" }));
    await settle();
    expect(screen.getByRole("alert").textContent).toBe(
      KURA_MESSAGES["MSG-085"],
    );
    expect(isColored()).toBe(true);
  });

  it("端末のキーボードの高さだけ、欄を上げる", async () => {
    const view = Object.assign(new EventTarget(), {
      height: window.innerHeight,
      offsetTop: 0,
      scale: 1,
    });
    vi.stubGlobal("visualViewport", view);
    await open();
    await press();
    const panel = screen.getByRole("region", { name: "蔵" });
    expect(panel.style.bottom).toBe("0px");
    act(() => {
      view.height -= 300;
      view.dispatchEvent(new Event("resize"));
    });
    expect(panel.style.bottom).toBe("300px");
  });

  it("文言は M23 と同じで、押す場所は 44 ピクセル四方以上", async () => {
    for (const [id, text] of Object.entries(KURA_MESSAGES)) {
      expect(formatMessage(id as keyof typeof KURA_MESSAGES)).toBe(text);
    }
    vi.useRealTimers();
    const root = await compiledGlobals();
    kept = true;
    render(<KuraKeepButton contentId={5} />);
    await act(async () => undefined);
    fireEvent.click(icon());
    await act(async () => undefined);
    const pressables = [
      ...document.querySelectorAll<HTMLElement>("button, input"),
    ];
    expect(pressables).toHaveLength(5);
    expect(smallPressables(root, pressables)).toEqual([]);
  });
});
