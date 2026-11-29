import { readFileSync } from "node:fs";
import { NexusError } from "../server/shared/errors";
import { formatMessage } from "../server/shared/messages";
import type { VocabService } from "../server/vocab/index";
import type { CommandOutput } from "./sender-key";

// 管理のコマンド M30 の `vocab import|export`（DD-01 M30。DD-02 FN-056。CR-034）。
// 切り替えの日に、sharpen の台帳 `docs/英単語ログ.md` を1回取り込む（単語帳が空のときだけ。1件でも読めなければ
// 1件も入れない）。戻すときは `vocab export` が同じ9列の表を標準出力に書き出す（V4 の答え）。

export interface VocabCommandDeps {
  vocab: VocabService;
  output: CommandOutput;
  readFile?: (path: string) => string;
}

const USAGE = "使い方: vocab import <台帳の md のパス> | vocab export";

export function runVocabCommand(
  args: readonly string[],
  deps: VocabCommandDeps,
): number {
  const { vocab, output } = deps;
  const readFile = deps.readFile ?? ((path) => readFileSync(path, "utf8"));
  const [subcommand, ...rest] = args;
  if (subcommand === "import" && rest.length === 1) {
    let markdown: string;
    try {
      markdown = readFile(rest[0]);
    } catch (error) {
      output.err(
        formatMessage("MSG-068", {
          理由: `台帳を読めない: ${(error as Error).message}`,
        }),
      );
      return 1;
    }
    try {
      const { count } = vocab.importLedger(markdown);
      output.out(formatMessage("MSG-067", { 件数: count }));
      return 0;
    } catch (error) {
      if (
        error instanceof NexusError &&
        (error.code === "INPUT_INVALID" || error.code === "RULE_VIOLATION")
      ) {
        output.err(
          formatMessage("MSG-068", {
            理由:
              error.code === "RULE_VIOLATION"
                ? "単語帳が空でない"
                : error.message,
          }),
        );
        return 1;
      }
      throw error;
    }
  }
  if (subcommand === "export" && rest.length === 0) {
    output.out(vocab.exportLedger());
    return 0;
  }
  output.err(USAGE);
  return 1;
}
