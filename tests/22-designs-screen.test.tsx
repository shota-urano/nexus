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
import DesignsRoute from "../src/app/(screens)/designs/page";
import LibraryRoute from "../src/app/(screens)/library/page";
import manifest from "../src/app/manifest";
import { type DesignLink, pickSharedUrl } from "../src/contracts/designs";
import {
  bookmarkletOf,
  DesignsScreen,
  hostOf,
} from "../src/screens/designs/designs-screen";
import { DESIGN_MESSAGES } from "../src/screens/designs/messages";
import { MESSAGES } from "../src/server/shared/messages";

// 22-designs の実装単位2: Designs の画面 SCR-021（M48）、Library の上の Designs の行（M05）、
// manifest の `share_target`（M01）。CR-043。受け入れ基準は DD-10 TC215。

const ANALYZED: DesignLink = {
  designId: 2,
  url: "https://www.gallery.example/list",
  note: "余白の参考",
  kind: null,
  createdAt: "2026-12-10T09:00:00.000+09:00",
  analyzedAt: "2026-12-10T12:00:00.000+09:00",
  detectedKind: "gallery",
  resultNote: "カードの並びが整っている",
  entryId: null,
};

const PENDING: DesignLink = {
  designId: 1,
  url: "https://site.example/",
  note: "",
  kind: "site",
  createdAt: "2026-12-09T09:00:00.000+09:00",
  analyzedAt: null,
  detectedKind: null,
  resultNote: null,
  entryId: null,
};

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
  vi.unstubAllGlobals();
});

function saved(item: Partial<DesignLink>): DesignLink {
  return {
    designId: 3,
    url: "https://new.example/a",
    note: "",
    kind: null,
    createdAt: "2026-12-11T09:00:00.000+09:00",
    analyzedAt: null,
    detectedKind: null,
    resultNote: null,
    entryId: null,
    ...item,
  };
}

describe("TC215 Designs の画面（SCR-021。CR-043）", () => {
  it("文言は BD-09 と同じ", () => {
    for (const id of [
      "MSG-003",
      "MSG-019",
      "MSG-078",
      "MSG-079",
      "MSG-080",
    ] as const) {
      expect(DESIGN_MESSAGES[id]).toBe(MESSAGES[id].text);
    }
  });

  it("一覧に場所の名前、種類、メモ、解析済みと解析待ち、AI の一言を出す（CR-044 で種類と解析待ちの名前を直した）", async () => {
    stub(() => json({ items: [ANALYZED, PENDING] }));
    render(<DesignsScreen initialTab="links" />);
    const rows = await screen.findAllByTestId("design-row");
    expect(rows).toHaveLength(2);
    const first = within(rows[0]);
    expect(first.getByText("gallery.example")).toBeTruthy();
    expect(first.getByText(ANALYZED.url)).toBeTruthy();
    expect(first.getByText("AI: 一覧")).toBeTruthy();
    expect(first.getByText("余白の参考")).toBeTruthy();
    expect(first.getByText("解析済み")).toBeTruthy();
    expect(first.getByText("AI: カードの並びが整っている")).toBeTruthy();
    expect(
      first
        .getByRole("link", { name: /gallery\.example/ })
        .getAttribute("target"),
    ).toBe("_blank");
    const second = within(rows[1]);
    expect(second.getByText("詳細")).toBeTruthy();
    expect(second.getByText("解析待ち")).toBeTruthy();
    expect(hostOf("https://WWW.Example.com/x")).toBe("example.com");
  });

  it("残すと POST を1回送り、先頭に足して欄を空にする。同じ URL は MSG-080", async () => {
    let posts = 0;
    stub((url, init) => {
      if (init?.method === "POST") {
        posts += 1;
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        return posts === 1
          ? json(
              { item: saved({ note: String(body.note) }), duplicate: false },
              201,
            )
          : json({ item: PENDING, duplicate: true }, 200);
      }
      return json({ items: [PENDING] });
    });
    render(<DesignsScreen initialTab="links" />);
    await screen.findAllByTestId("design-row");

    const urlField = screen.getByLabelText("URL") as HTMLInputElement;
    const noteField = screen.getByLabelText(
      "一言のメモ（なくてもよい）",
    ) as HTMLTextAreaElement;
    fireEvent.change(urlField, {
      target: { value: " https://new.example/a " },
    });
    fireEvent.change(noteField, { target: { value: "動きがいい" } });
    const siteButton = screen.getByRole("button", { name: "詳細" });
    fireEvent.click(siteButton);
    expect(siteButton.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(siteButton);
    expect(siteButton.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "残す" }));

    await waitFor(() =>
      expect(screen.getAllByTestId("design-row")).toHaveLength(2),
    );
    const sent = calls("POST", "/api/app/designs");
    expect(sent).toHaveLength(1);
    expect(JSON.parse(String((sent[0][1] as RequestInit).body))).toEqual({
      url: "https://new.example/a",
      note: "動きがいい",
    });
    expect(
      within(screen.getAllByTestId("design-row")[0]).getByText("new.example"),
    ).toBeTruthy();
    expect(urlField.value).toBe("");
    expect(noteField.value).toBe("");

    fireEvent.change(urlField, { target: { value: PENDING.url } });
    fireEvent.click(screen.getByRole("button", { name: "残す" }));
    expect(await screen.findByText(DESIGN_MESSAGES["MSG-080"])).toBeTruthy();
    expect(screen.getAllByTestId("design-row")).toHaveLength(2);
    expect(
      within(screen.getAllByTestId("design-row")[0]).getByText("site.example"),
    ).toBeTruthy();
  });

  it("一覧を読む前に残した行も先頭に出し、待つ間に打ち直した欄は消さない（Codex の点検）", async () => {
    const gate: { list?: () => void; post?: () => void } = {};
    fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") {
        await new Promise<void>((resolve) => {
          gate.post = resolve;
        });
        return json({ item: saved({}), duplicate: false }, 201);
      }
      await new Promise<void>((resolve) => {
        gate.list = resolve;
      });
      return json({ items: [PENDING] });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<DesignsScreen initialTab="links" />);
    const urlField = screen.getByLabelText("URL") as HTMLInputElement;
    fireEvent.change(urlField, { target: { value: "https://new.example/a" } });
    fireEvent.click(screen.getByRole("button", { name: "残す" }));
    await waitFor(() => expect(gate.post).toBeDefined());
    fireEvent.change(urlField, { target: { value: "https://next.example/" } });
    gate.post?.();
    await waitFor(() =>
      expect(calls("POST", "/api/app/designs")).toHaveLength(1),
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "残す" })).toBeTruthy(),
    );
    expect(await screen.findByText("new.example")).toBeTruthy();
    expect(urlField.value).toBe("https://next.example/");
    gate.list?.();
    await waitFor(() =>
      expect(screen.getAllByTestId("design-row")).toHaveLength(2),
    );
    const rows = screen.getAllByTestId("design-row");
    expect(within(rows[0]).getByText("new.example")).toBeTruthy();
  });

  it("一覧が読めなくても、残した行は出す（読み終える前と後の両方。Codex の点検）", async () => {
    for (const order of ["save-first", "fail-first"] as const) {
      const gate: { list?: () => void } = {};
      fetchMock = vi.fn(
        async (_input: RequestInfo | URL, init?: RequestInit) => {
          if (init?.method === "POST") {
            return json({ item: saved({}), duplicate: false }, 201);
          }
          if (order === "save-first") {
            await new Promise<void>((resolve) => {
              gate.list = resolve;
            });
          }
          return json({ error: { code: "internal" } }, 500);
        },
      );
      vi.stubGlobal("fetch", fetchMock);
      render(<DesignsScreen initialTab="links" />);
      if (order === "fail-first") {
        expect(
          await screen.findByText(DESIGN_MESSAGES["MSG-019"]),
        ).toBeTruthy();
      }
      fireEvent.change(screen.getByLabelText("URL"), {
        target: { value: "https://new.example/a" },
      });
      fireEvent.click(screen.getByRole("button", { name: "残す" }));
      expect(await screen.findByText("new.example")).toBeTruthy();
      gate.list?.();
      expect(await screen.findByText(DESIGN_MESSAGES["MSG-019"])).toBeTruthy();
      expect(screen.getAllByTestId("design-row")).toHaveLength(1);
      cleanup();
    }
  });

  it("一覧を読み終える前に消した行は、遅れて届いた一覧でも出さない（Codex の点検）", async () => {
    const gate: { list?: () => void } = {};
    fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") {
        return json({ item: PENDING, duplicate: true }, 200);
      }
      if (init?.method === "DELETE") return new Response(null, { status: 204 });
      await new Promise<void>((resolve) => {
        gate.list = resolve;
      });
      return json({ items: [ANALYZED, PENDING] });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<DesignsScreen initialTab="links" />);
    fireEvent.change(screen.getByLabelText("URL"), {
      target: { value: PENDING.url },
    });
    fireEvent.click(screen.getByRole("button", { name: "残す" }));
    const row = await screen.findByTestId("design-row");
    fireEvent.click(within(row).getByRole("button", { name: "消す" }));
    await waitFor(() =>
      expect(screen.queryAllByTestId("design-row")).toHaveLength(0),
    );
    gate.list?.();
    await waitFor(() =>
      expect(screen.getAllByTestId("design-row")).toHaveLength(1),
    );
    expect(screen.queryByText("site.example")).toBeNull();
    expect(screen.getByText("gallery.example")).toBeTruthy();
  });

  it("形の違う URL は送らずに MSG-079。500 は MSG-003（残す）で欄の文が残る", async () => {
    stub((_url, init) =>
      init?.method === "POST"
        ? json({ error: { code: "internal", messageId: "MSG-003" } }, 500)
        : json({ items: [] }),
    );
    render(<DesignsScreen initialTab="links" />);
    expect(await screen.findByText(DESIGN_MESSAGES["MSG-078"])).toBeTruthy();

    const urlField = screen.getByLabelText("URL") as HTMLInputElement;
    fireEvent.change(urlField, { target: { value: "example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "残す" }));
    expect(await screen.findByText(DESIGN_MESSAGES["MSG-079"])).toBeTruthy();
    expect(calls("POST", "/api/app/designs")).toHaveLength(0);

    fireEvent.change(urlField, { target: { value: "https://x.example/" } });
    expect(screen.queryByText(DESIGN_MESSAGES["MSG-079"])).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "残す" }));
    expect(
      await screen.findByText("残すできませんでした。もう一度押してください。"),
    ).toBeTruthy();
    expect(urlField.value).toBe("https://x.example/");
  });

  it("消すと行が消える。失敗は MSG-003（消す）で行が残る", async () => {
    let fail = false;
    stub((_url, init) => {
      if (init?.method === "DELETE") {
        return fail
          ? json({ error: { code: "internal" } }, 500)
          : new Response(null, { status: 204 });
      }
      return json({ items: [ANALYZED, PENDING] });
    });
    render(<DesignsScreen initialTab="links" />);
    const rows = await screen.findAllByTestId("design-row");
    fireEvent.click(within(rows[0]).getByRole("button", { name: "消す" }));
    await waitFor(() =>
      expect(screen.getAllByTestId("design-row")).toHaveLength(1),
    );
    expect(calls("DELETE", "/api/app/designs/2")).toHaveLength(1);

    fail = true;
    fireEvent.click(
      within(screen.getAllByTestId("design-row")[0]).getByRole("button", {
        name: "消す",
      }),
    );
    expect(
      await screen.findByText("消すできませんでした。もう一度押してください。"),
    ).toBeTruthy();
    expect(screen.getAllByTestId("design-row")).toHaveLength(1);
  });

  it("読めなければ MSG-019 を出し、欄は使える", async () => {
    stub(() => json({ error: { code: "internal" } }, 500));
    render(<DesignsScreen initialTab="links" />);
    expect(await screen.findByText(DESIGN_MESSAGES["MSG-019"])).toBeTruthy();
    expect((screen.getByLabelText("URL") as HTMLInputElement).disabled).toBe(
      false,
    );
  });

  it("道の text の URL を欄に入れる（共有とブックマークレット）", async () => {
    stub(() => json({ items: [] }));
    expect(pickSharedUrl({ text: "見て https://a.example/x " })).toBe(
      "https://a.example/x",
    );
    expect(
      pickSharedUrl({ url: " https://u.example ", text: "https://t" }),
    ).toBe("https://u.example");
    expect(pickSharedUrl({ title: "https://title.example/" })).toBe(
      "https://title.example/",
    );
    expect(pickSharedUrl({ title: "ただの題", text: "文だけ" })).toBeNull();

    render(
      await DesignsRoute({
        searchParams: Promise.resolve({
          text: "見て https://a.example/x ",
          title: "題",
        }),
      }),
    );
    expect((screen.getByLabelText("URL") as HTMLInputElement).value).toBe(
      "https://a.example/x",
    );
  });

  it("ほかの入れ方にブックマークレットを出す", async () => {
    stub(() => json({ items: [] }));
    render(<DesignsScreen initialTab="links" />);
    fireEvent.click(screen.getByText("ほかの入れ方"));
    const bookmarklet = bookmarkletOf(window.location.origin);
    expect(screen.getByText(bookmarklet)).toBeTruthy();
    expect(bookmarklet.startsWith("javascript:")).toBe(true);
    expect(bookmarklet).toContain(`"${window.location.origin}/designs"`);
    expect(bookmarklet).toContain("encodeURIComponent(location.href)");
  });

  it("Library の上に Designs の行があり、manifest の share_target が /designs を GET で開く", () => {
    stub(() => json({ items: [], nextCursor: null }));
    render(<LibraryRoute />);
    const entry = screen.getByTestId("designs-entry");
    expect(entry.getAttribute("href")).toBe("/designs");
    expect(within(entry).getByText("Designs")).toBeTruthy();

    expect(manifest().share_target).toEqual({
      action: "/designs",
      method: "GET",
      params: { title: "title", text: "text", url: "url" },
    });
  });
});
