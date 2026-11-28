// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import tailwindcss from "@tailwindcss/postcss";
import { cleanup, render } from "@testing-library/react";
import postcss, { type AtRule, type Root } from "postcss";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { TopBar } from "../src/app/(screens)/_frame/top-bar";
import { HomeScreen } from "../src/screens/home/home-screen";

// 06-app-shell の実装単位（上の帯とホームの見出しの NEXUS のロゴの大きさ。USL-329 項目7）。
// 受け入れ基準:
// - 上の帯（M01 の TopBar）のロゴと、ホーム（SCR-001）の見出しのロゴが、幅 768 ピクセル未満で 48 ピクセル四方、
//   768 ピクセル以上（iPad 以上。BD-03 SCR-011 の「iPad 以上（幅 768 ピクセル以上）」）で 56 ピクセル四方である。

const ROOT = resolve(__dirname, "..");
const GLOBALS_CSS = join(ROOT, "src/app/globals.css");
const LOGO_PATH = "/img/home/logo_001.png";
// 1rem を 16 ピクセルとして扱う（ブラウザの既定）。
const REM_PX = 16;
const IPAD_MIN_WIDTH_PX = 768;

let compiled: Root;
let vars: Map<string, string>;

beforeAll(async () => {
  const result = await postcss([tailwindcss({ base: ROOT })]).process(
    readFileSync(GLOBALS_CSS, "utf8"),
    { from: GLOBALS_CSS },
  );
  compiled = result.root;
  vars = new Map();
  compiled.walkDecls(/^--/, (decl) => {
    vars.set(decl.prop, decl.value.trim());
  });
}, 60_000);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function resolveVars(value: string, depth = 0): string {
  if (depth > 10) return value;
  const replaced = value.replace(
    /var\(\s*(--[a-z0-9-]+)\s*(?:,\s*([^)]*))?\)/gi,
    (_, name: string, fallback?: string) =>
      vars.get(name) ?? fallback?.trim() ?? "",
  );
  return replaced === value ? value.trim() : resolveVars(replaced, depth + 1);
}

// 長さ（px か rem）か、`calc(0.25rem * 12)` の形をピクセルにする。読めなければ undefined。
function toPx(value: string): number | undefined {
  const v = value.trim();
  const plain = /^(-?[\d.]+)(px|rem)$/.exec(v);
  if (plain)
    return plain[2] === "rem" ? Number(plain[1]) * REM_PX : Number(plain[1]);
  const calc = /^calc\(\s*([\d.]+)(px|rem)\s*\*\s*([\d.]+)\s*\)$/.exec(v);
  if (calc) {
    const unit = calc[2] === "rem" ? REM_PX : 1;
    return Number(calc[1]) * unit * Number(calc[3]);
  }
  return undefined;
}

// 包む @media が、幅 `width` ピクセルの画面で当たるか（min-width と `width >=` だけを読む）。
function mediaMatches(rule: { parent?: unknown }, width: number): boolean {
  let node = rule.parent as AtRule | Root | undefined;
  while (node && node.type !== "root") {
    if (node.type === "atrule" && node.name === "media") {
      const m =
        /\(\s*(?:min-width\s*:|width\s*>=)\s*([\d.]+(?:px|rem))\s*\)/.exec(
          node.params,
        );
      if (!m) return false;
      const min = toPx(m[1]);
      if (min === undefined || width < min) return false;
    }
    node = node.parent as AtRule | Root | undefined;
  }
  return true;
}

// 幅 `screenWidth` の画面で、要素の class が決める幅と高さ（後に書かれた規則が勝つ）。
function sizeAt(el: Element, screenWidth: number) {
  const classes = new Set(
    (el.getAttribute("class") ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .map((c) => `.${c}`),
  );
  const size: { width?: number; height?: number } = {};
  compiled.walkRules((rule) => {
    const selectors = rule.selectors.map((s) =>
      s.trim().replace(/\\(.)/g, "$1"),
    );
    if (!selectors.some((s) => classes.has(s))) return;
    if (!mediaMatches(rule, screenWidth)) return;
    rule.walkDecls((decl) => {
      if (decl.prop !== "width" && decl.prop !== "height") return;
      const px = toPx(resolveVars(decl.value));
      if (px !== undefined) size[decl.prop] = px;
    });
  });
  return size;
}

function topBarLogo(): Element {
  const { container } = render(<TopBar title="Inbox" />);
  const img = container.querySelector(`a[href="/"] img[src="${LOGO_PATH}"]`);
  if (!img) throw new Error("上の帯にロゴが無い");
  return img;
}

function homeLogo(): Element {
  // ホームの値は返さない（見出しは値を待たずに描く）。
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise<Response>(() => {})),
  );
  const { container } = render(
    <HomeScreen now={new Date("2026-11-30T23:00:00.000Z")} />,
  );
  const img = container.querySelector(`header img[src="${LOGO_PATH}"]`);
  if (!img) throw new Error("ホームの見出しにロゴが無い");
  return img;
}

describe.each([
  ["上の帯（TopBar）", topBarLogo],
  ["ホームの見出し", homeLogo],
])("%sのロゴの大きさ", (_, logo) => {
  it("幅 768 ピクセル未満（390 ピクセル）で 48 ピクセル四方である", () => {
    expect(sizeAt(logo(), 390)).toEqual({ width: 48, height: 48 });
  });

  it("幅 768 ピクセル以上（768、1180 ピクセル）で 56 ピクセル四方である", () => {
    const el = logo();
    expect(sizeAt(el, IPAD_MIN_WIDTH_PX)).toEqual({ width: 56, height: 56 });
    expect(sizeAt(el, 1180)).toEqual({ width: 56, height: 56 });
  });

  it("幅 767 ピクセルではまだ 48 ピクセル四方である", () => {
    expect(sizeAt(logo(), IPAD_MIN_WIDTH_PX - 1)).toEqual({
      width: 48,
      height: 48,
    });
  });
});
