// @vitest-environment jsdom
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { postNotices } from "../src/app/api/_entry/notice";
import type { NoticeSummary } from "../src/contracts/notice";
import { NoticesScreen } from "../src/screens/notices/notices-screen";
import { createSenderKeys } from "../src/server/auth/sender-key";
import { type Database, openDatabase } from "../src/server/db/connection";
import {
  MIGRATIONS_DIR,
  applyMigrations,
  readMigrations,
} from "../src/server/db/migrations";
import { createNotices } from "../src/server/notices";
import { createFakeClock } from "../src/server/shared/clock";
import { createLogger } from "../src/server/shared/logger";

// 18-notice の CR-037 の実装単位: 知らせの送り元に sharpen、se を足す
// （マイグレーション 0010-notice-senders.sql、M12 の IF-015、M39、M40 の送り元の名前）。
// 受け入れ基準は DD-10 TC200、TC201。

const NOW = "2026-12-01T08:00:00.000+09:00";
const SENDER_URL = "http://127.0.0.1:48400/api/notices";
const clock = createFakeClock(NOW);

let dir: string;
let db: Database;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nexus-notice-senders-"));
  clock.set(NOW);
  db = openDatabase(join(dir, "nexus.db"));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  if (db.isOpen) db.close();
  rmSync(dir, { recursive: true, force: true });
});

async function send(key: string, slug: string) {
  const response = await postNotices({
    logger: createLogger({ process: "web", clock, dir: join(dir, "logs") }),
    senderKeys: createSenderKeys({ db, clock }),
    notices: createNotices({ db, clock }),
  })(
    new Request(SENDER_URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        items: [{ slug, kind: "alert", title: `失敗 ${slug}` }],
      }),
    }),
  );
  return response.status;
}

describe("TC200 知らせの送り元に sharpen、se を足す（FN-049、M12、0010-notice-senders.sql。CR-037）", () => {
  it("0010 を当てても前の知らせと鍵が残り、sharpen と se の鍵で送れる。se の鍵は IF-015 だけに通る。dev-run は足さない（2026-11-30 本人）", async () => {
    const all = readMigrations(MIGRATIONS_DIR);
    applyMigrations(
      db,
      all.filter((m) => m.version <= 9),
      clock,
    );
    const keys = createSenderKeys({ db, clock });
    const KV = keys.issue("vuln-watch").key;
    expect(await send(KV, "kev-1")).toBe(200);
    expect(() => keys.issue("se")).toThrow();

    expect(applyMigrations(db, all, clock)).toContain(10);
    expect(db.prepare("SELECT sender, slug FROM notice").all()).toEqual([
      { sender: "vuln-watch", slug: "kev-1" },
    ]);
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(
      db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'notice_level_ix'",
        )
        .all(),
    ).toHaveLength(1);

    const after = createSenderKeys({ db, clock });
    expect(after.verify(KV, "IF-015")).toBe("vuln-watch");
    const KS = after.issue("sharpen").key;
    const KSE = after.issue("se").key;
    expect(() => after.issue("dev-run")).toThrow();
    const KB = after.issue("brain-harness").key;
    expect(await send(KS, "set-failed")).toBe(200);
    expect(await send(KSE, "question-1")).toBe(200);
    expect(await send(KB, "x")).toBe(401);
    expect(
      createNotices({ db, clock })
        .list()
        .map((n) => n.sender)
        .sort(),
    ).toEqual(["se", "sharpen", "vuln-watch"]);

    for (const key of [KSE]) {
      expect(after.verify(key, "IF-015")).not.toBeNull();
      expect(after.verify(key, "IF-016")).toBeNull();
      expect(after.verify(key, "IF-001")).toBeNull();
    }
    expect(after.verify(KS, "IF-002")).toBe("sharpen");
  });

  it("kura-capture の鍵で失敗の知らせを送れる（CR-049）", async () => {
    applyMigrations(db, readMigrations(MIGRATIONS_DIR), clock);
    const KU = createSenderKeys({ db, clock }).issue("kura-capture").key;
    expect(await send(KU, "kura-fail-1")).toBe(200);
    expect(
      createNotices({ db, clock })
        .list()
        .map((n) => n.sender),
    ).toEqual(["kura-capture"]);
  });
});

function summary(
  contentId: number,
  sender: NoticeSummary["sender"],
): NoticeSummary {
  return {
    contentId,
    sender,
    level: "alert",
    severity: null,
    title: `知らせ ${sender}`,
    receivedAt: "2026-11-30T08:00:00.000+09:00",
    isNew: true,
    isRead: false,
    isSaved: false,
  };
}

describe("TC201 知らせの一覧の送り元の名前（SCR-017-O02。CR-037）", () => {
  it("sharpen、se の知らせは識別子と同じ英語の字（sharpen、se）で出す", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              items: [
                summary(1, "sharpen"),
                summary(2, "se"),
                summary(3, "kura-capture"),
              ],
            }),
            { headers: { "content-type": "application/json" } },
          ),
      ),
    );
    render(<NoticesScreen />);
    expect(await screen.findByText("sharpen")).toBeTruthy();
    expect(screen.getByText("se")).toBeTruthy();
    expect(screen.getByText("蔵の取り込み")).toBeTruthy();
  });
});
