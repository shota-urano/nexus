"use client";

import { useRef, useState } from "react";
import { putMemoRestatement } from "../../client/memo-followup";
import {
  type MemoFollowup,
  type MemoFollowupState,
  RESTATEMENT_MAX_CHARS,
} from "../../contracts/memo-followup";

// SCR-006 AI チャットの中のメモの続き（DD-01 M06。BD-03 SCR-006-O07〜O11、I02、A11〜A14。CR-032）。
// `/memo` の「残した」の行の下に、続きを状態ごとに出す（本人回答 2026-11-29。Q-117）。
// - 候補待ち: 待っていることだけを出す（候補が届く前は言い直せない。Q-121）。
// - 言い直し待ち: 候補（AI。概念にならない）を出し、言い直しの欄と「残す」「今回は概念なし」を置く。
//   言い直しはそのまま送り、言い換えない。
// - 想起・下書き待ち: 言い直しを出し、brain-harness が受け取る前は「打ち直す」を置く（Q-120）。
// - 完了: 言い直し、想起（最大3件）、投稿の下書きと「コピー」を出す。NEXUS は投稿しない。
//   下書きが完了から30日で消えた後は、消したことを出す（概念なしは下書きが無いので出さない）。
// 会話の記録として出すだけで、AI に渡す文脈には入れない（NFR-016）。

export const MEMO_FOLLOWUP_MESSAGES = {
  "MSG-019": "内容を読み込めませんでした。もう一度開いてください。",
  "MSG-057": "この言い直しは、もう変えられません。",
} as const;

const STATE_LABELS: Record<MemoFollowupState, string> = {
  awaiting_candidates: "候補を作っています",
  awaiting_restatement: "言い直してください",
  awaiting_recall: "想起と下書きを作っています",
  done: "完了",
};

const buttonClass =
  "inline-flex min-h-11 items-center justify-center rounded-hud border border-hud-line px-3 text-sm disabled:opacity-50";

export function MemoFollowupBlock({
  item,
  onChange,
}: {
  item: MemoFollowup;
  onChange: (next: MemoFollowup) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const showForm =
    item.state === "awaiting_restatement" ||
    (editing && item.state === "awaiting_recall" && !item.restatementTaken);

  const send = async (body: { text: string } | { noConcept: true }) => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError(null);
    try {
      const result = await putMemoRestatement(item.captureId, body);
      if (result.status === "ok") {
        onChange(result.value);
        setEditing(false);
        setText("");
      } else if (result.status === "locked") {
        setError(MEMO_FOLLOWUP_MESSAGES["MSG-057"]);
      } else if (result.status === "failed") {
        setError(MEMO_FOLLOWUP_MESSAGES["MSG-019"]);
      }
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const copy = async () => {
    if (item.draftMd === null) return;
    try {
      await navigator.clipboard.writeText(item.draftMd);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section
      aria-label="メモの続き"
      data-testid="memo-followup"
      className="mt-2 border-t border-dashed border-hud-amber/40 pt-2"
    >
      <p className="flex flex-wrap items-center gap-2 text-xs text-hud-muted">
        <span className="font-bold text-hud-text">メモの続き</span>
        <span className="rounded-full border border-hud-line px-2">
          {STATE_LABELS[item.state]}
        </span>
      </p>

      {(item.state === "awaiting_candidates" ||
        item.state === "awaiting_recall") && (
        <p className="pt-2 text-xs text-hud-muted">
          brain-harness が数分ごとに拾って作ります。
        </p>
      )}

      {item.candidates !== null && item.state === "awaiting_restatement" && (
        <section aria-label="概念の候補" className="pt-2">
          <h3 className="text-xs font-bold">候補（AI。概念にはなりません）</h3>
          <ol className="list-decimal pl-5">
            {item.candidates.map((candidate) => (
              <li key={candidate}>{candidate}</li>
            ))}
          </ol>
        </section>
      )}

      {item.state !== "awaiting_candidates" &&
        item.state !== "awaiting_restatement" &&
        !showForm && (
          <p className="pt-2">
            <span className="text-xs text-hud-muted">あなたの言い直し: </span>
            {item.noConcept ? "今回は概念なし" : item.restatement}
          </p>
        )}

      {showForm && (
        <form
          className="pt-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim() !== "") void send({ text });
          }}
        >
          <label
            className="block text-xs font-bold"
            htmlFor={`restate-${item.captureId}`}
          >
            自分の言葉で言い直す
          </label>
          <input
            id={`restate-${item.captureId}`}
            type="text"
            value={text}
            onChange={(event) => {
              const value = event.target.value.replace(/[\r\n]/g, "");
              if ([...value].length <= RESTATEMENT_MAX_CHARS) setText(value);
            }}
            className="my-2 min-h-11 w-full rounded-lg border border-hud-line bg-hud-field px-2 text-base"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={sending || text.trim() === ""}
              className={buttonClass}
            >
              残す
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => void send({ noConcept: true })}
              className={buttonClass}
            >
              今回は概念なし
            </button>
          </div>
        </form>
      )}

      {item.state === "awaiting_recall" &&
        !item.restatementTaken &&
        !editing && (
          <button
            type="button"
            onClick={() => {
              setText(item.restatement ?? "");
              setEditing(true);
            }}
            className={`${buttonClass} mt-2`}
          >
            打ち直す
          </button>
        )}

      {item.state === "done" && (
        <>
          {item.recalls !== null && item.recalls.length > 0 && (
            <section aria-label="想起" className="pt-2">
              <h3 className="text-xs font-bold">ふっと思い出し</h3>
              <ul className="flex flex-col gap-1 pt-1">
                {item.recalls.map((recall) => (
                  <li key={`${recall.text}-${recall.source}`}>
                    {recall.text}
                    {recall.connection !== "" && (
                      <span className="block text-hud-muted">
                        つながり: {recall.connection}
                      </span>
                    )}
                    {recall.source !== "" && (
                      <span className="block text-xs text-hud-muted">
                        {recall.source}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {item.draftMd === null && !item.noConcept && (
            <p className="pt-2 text-xs text-hud-muted">
              下書きは消しました（30日）
            </p>
          )}
          {item.draftMd !== null && (
            <section aria-label="投稿の下書き" className="pt-2">
              <h3 className="text-xs font-bold">
                投稿の下書き（NEXUS は投稿しません）
              </h3>
              <p className="my-1 whitespace-pre-wrap rounded-lg border border-dashed border-hud-amber/60 p-2">
                {item.draftMd}
              </p>
              <button
                type="button"
                onClick={() => void copy()}
                className={buttonClass}
              >
                コピー
              </button>
              {copied && (
                <span role="status" className="pl-2 text-xs text-hud-muted">
                  コピーしました
                </span>
              )}
            </section>
          )}
        </>
      )}

      {error !== null && (
        <p role="alert" className="pt-2 text-sm text-hud-warn">
          {error}
        </p>
      )}
    </section>
  );
}
