"use client";

import {
  type ChangeEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  createConversation,
  DEFAULT_STREAM_RETRY_MS,
  fetchConversation,
  fetchConversations,
  postQuestion,
  postReplyAction,
  type ReplyAction,
  streamReply,
} from "../../client/chat";
import {
  type ChatMessage,
  type Conversation,
  type ConversationDetail,
  QUESTION_MAX_CHARS,
  type QuestionTarget,
} from "../../contracts/chat";
import { postCapture } from "../../client/capture";
import { fetchConversationCaptures } from "../../client/memo-followup";
import { type CaptureKind, parseCaptureCommand } from "../../contracts/capture";
import type {
  ConversationCapture,
  MemoFollowup,
} from "../../contracts/memo-followup";
import { BottomSheet } from "../../ui/bottom-sheet";
import { EmptyState } from "../../ui/empty-state";
import { formatListDate } from "../../ui/list-date";
import { QuestionTargetBadge } from "../../ui/question-target-badge";
import { ReceivedText } from "../../ui/received-text";
import { MemoFollowupBlock } from "./memo-followup";
import { CHAT_MESSAGES } from "./messages";

// SCR-006 AI チャット（DD-01 M06。BD-03 SCR-006、BD-02 FN-014〜FN-016、BD-09 5章）。
// M02〜M04 から対象（内容ID と選んだ箇所。無ければ null）を受けて、下から出る面で開く。
// - A01 開いたら、対象の内容の前の会話を読み（`listConversations`）、一番新しい会話の発言を出す。
//   無ければ今の対象で新しい会話を作る（`createConversation`。対象が無ければ MSG-011）。
// - O02 前の会話の選択肢には、最初の質問の書き出しと最後に話した日時を出す。書き出しは
//   `listConversations` の `firstQuestionText` から取り、会話ごとに `getConversation` を呼ばない
//   （CR-017）。面を開いたときに呼ぶのは、`listConversations` と一番新しい会話の `getConversation` だけ。
// - 見た目（色、余白、枠、光）は BD-13 の試作 `prototype/components/Chat.tsx` に合わせる。
//   色は Tailwind の設定（src/app/globals.css の @theme）の値を使い、ここには直に書かない。
// - O01 対象の印は、出している会話の対象から出す（前の会話を選んだら、その会話の対象で続ける。DD-02 FN-014）。
// - A04 「送る」は、押してから質問を受け付けたと返るまでと、同じ会話の応答が作成中のあいだ押せなくする
//   （BD-09 5章 誤操作の防止、BD-02 FN-015）。失敗したら質問の文を欄に残す。
// - 作成中の応答は `streamReply` で少しずつ受ける。開き直したときも、作成中なら続きから受ける（ADR-013）。
// - 応答の状態ごとに「止める」（作成中）、「送り直す」（失敗か中止）、「やめる」（失敗）を出し、
//   押してから結果が出るまで押せなくする。
// - 401（MSG-020）のときは何も出さない。全面の知らせは M01 の枠が出す。
// - 書き残し（CR-031。BD-03 SCR-006-O05、O06、A08、A09）: 欄の文が `/memo`、`/try`、`/neta`、`/kura` で始まるときは、
//   質問として送らず（AI に渡さず）`postCapture` で書き残しにする。`/memo` は出している会話の対象を添え、
//   対象が無ければ送らずに MSG-054 を出す。コマンドの後に文が無ければ送らずに MSG-055 を出す。
//   残したら会話の中に「残した」の行を出す。書き残しは残した会話に結びつけて残し（`conversationId`）、
//   会話を開くたびに `listConversationCaptures` で読んで、発言と書いた日時の順に並べる（CR-032。Q-113 の答えを
//   変えた。閉じて開き直しても出る）。発言にはしないので、AI に渡す文脈には入らない（NFR-016）。
// - メモの続き（CR-032。BD-03 SCR-006-O07〜O11、A10）: `/memo` の「残した」の行の下に続きを出す（M06 の
//   `memo-followup.tsx`）。brain-harness を待っている続きがあるあいだは、間を空けて読み直す。
//   欄の文が `/` で始まり空白を含まないあいだ、欄の上にコマンドの候補を出し、押すと欄に入れる（Q-115 の答え）。

const SHEET_TITLE = "AI チャット";
// brain-harness を待っているメモの続きがあるあいだ、会話の書き残しを読み直す間（ミリ秒）。
export const CAPTURE_POLL_MS = 20000;
// 前の会話の選択肢に出す、最初の質問の書き出しの長さ（文字）。
const SNIPPET_CHARS = 30;

type Phase = "loading" | "ready" | "failed" | "unauthorized";

// 書き残しのコマンドの候補（BD-03 SCR-006-O05）。`/try` と `/neta` は出さない（打てば受ける。CR-049）。
const CAPTURE_COMMANDS: { kind: CaptureKind; hint: string }[] = [
  { kind: "kura", hint: "気になった物を蔵に入れる" },
  { kind: "memo", hint: "読んでいる内容と一言を残す" },
];

const CAPTURE_LABELS: Record<CaptureKind, string> = {
  memo: "メモ",
  try: "試したいこと",
  neta: "ネタ",
  kura: "蔵",
};

interface ConversationOption {
  conversation: Conversation;
  /** 最初の質問の書き出し。質問が無ければ null */
  snippet: string | null;
}

export function ChatSheet({
  open,
  onClose,
  target,
  conversationId = null,
}: {
  open: boolean;
  onClose: () => void;
  /** 質問の対象。ホームから開くときは null（対象の無い会話） */
  target: QuestionTarget | null;
  /** 開いたときに出す会話（ホームの「メモの続き」から。CR-032）。null なら対象の一番新しい会話 */
  conversationId?: number | null;
}) {
  return (
    <BottomSheet open={open} title={SHEET_TITLE} onClose={onClose} tone="hud">
      <ChatPanel target={target} initialConversationId={conversationId} />
    </BottomSheet>
  );
}

// 書き残しに、続きを待っているメモの続きがあるか（読み直す間を決める）。
function waitsForHarness(captures: ConversationCapture[]): boolean {
  return captures.some(
    (capture) =>
      capture.followup !== null &&
      (capture.followup.state === "awaiting_candidates" ||
        capture.followup.state === "awaiting_recall"),
  );
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

// 間を空ける。止めたら AbortError で終わる。
function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
  });
}

function countChars(text: string): number {
  return [...text].length;
}

// 最初の質問の本文から書き出しを作る。
function snippetOf(text: string | null | undefined): string | null {
  if (text === null || text === undefined) return null;
  const line = text.replace(/\s+/g, " ").trim();
  const chars = [...line];
  return chars.length > SNIPPET_CHARS
    ? `${chars.slice(0, SNIPPET_CHARS).join("")}…`
    : line;
}

// 今の日本時間の年。日付の書式（今年かどうか）を決める。
function thisYearInJapan(now: Date): number {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).getUTCFullYear();
}

// 日本時間の日時（`YYYY-MM-DDTHH:MM:SS.sss+09:00`）を「11月23日（月） 05:30」にする（BD-09 5章 表示書式）。
function formatDateTime(dateTime: string, thisYear: number): string {
  return `${formatListDate(dateTime.slice(0, 10), thisYear)} ${dateTime.slice(11, 16)}`;
}

function optionOf(conversation: Conversation): ConversationOption {
  return { conversation, snippet: snippetOf(conversation.firstQuestionText) };
}

function targetLabelOf(conversation: Conversation): string {
  const { target } = conversation;
  if (target === null) return "";
  if (target.kind === "phrase") return target.phrase ?? "";
  return conversation.targetTitle ?? "";
}

function noticeTextOf(message: ChatMessage): string | null {
  if (message.notice) return CHAT_MESSAGES[message.notice];
  if (message.replyState === "failed") return CHAT_MESSAGES["MSG-012"];
  if (message.replyState === "cancelled") return CHAT_MESSAGES["MSG-014"];
  return null;
}

function ChatPanel({
  target,
  initialConversationId,
}: {
  target: QuestionTarget | null;
  initialConversationId: number | null;
}) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [options, setOptions] = useState<ConversationOption[]>([]);
  const [current, setCurrent] = useState<ConversationDetail | null>(null);
  const [openNotice, setOpenNotice] = useState<"MSG-011" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  // 出している会話に残した書き残しとメモの続き（O06〜O12。会話の発言にしない。CR-032）。
  // どの会話の書き残しかも持ち、出している会話のものだけを出す。
  const [captureState, setCaptureState] = useState<{
    conversationId: number | null;
    items: ConversationCapture[];
  }>({ conversationId: null, items: [] });
  // 書き残しを読み直す合図（残した後に増やす）。
  const [captureReload, setCaptureReload] = useState(0);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);
  const [pending, setPending] = useState<ReadonlySet<number>>(new Set());
  const pendingRef = useRef(new Set<number>());
  const unmountRef = useRef(new AbortController());
  // 会話を選ぶか作るたびに増やす。古い求めの結果で、後から選んだ会話を置き換えないため（SCR-006-A02）。
  const selectionRef = useRef(0);
  const thisYear = thisYearInJapan(new Date());

  useEffect(() => {
    const controller = new AbortController();
    unmountRef.current = controller;
    return () => controller.abort();
  }, []);

  // 出している会話の発言を1つ変える。
  const updateMessage = useCallback(
    (messageId: number, change: (message: ChatMessage) => ChatMessage) => {
      setCurrent((detail) =>
        detail === null
          ? detail
          : {
              ...detail,
              messages: detail.messages.map((message) =>
                message.messageId === messageId ? change(message) : message,
              ),
            },
      );
    },
    [],
  );

  // A01: 対象と前の会話を読む。呼ぶ画面が描くたびに対象の値を作り直しても読み直さないよう、
  // 対象は中身（JSON の文）で比べる。
  const targetKey = JSON.stringify(target);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let target = JSON.parse(targetKey) as QuestionTarget | null;
    const run = async () => {
      const selection = selectionRef.current;
      // ホームの「メモの続き」から開いたときは、その会話を先に読み、その会話の対象で前の会話を並べる（CR-032）。
      let chosen: ConversationDetail | null = null;
      if (initialConversationId !== null) {
        const opened = await fetchConversation(initialConversationId, signal);
        if (opened.status === "unauthorized") {
          setPhase("unauthorized");
          return;
        }
        if (opened.status === "ok") {
          chosen = opened.value;
          target = chosen.conversation.target;
        }
      }
      const list = await fetchConversations(target?.contentId ?? null, signal);
      if (list.status !== "ok") {
        setPhase(list.status);
        return;
      }
      const items = list.value.items;
      if (items.length === 0) {
        const created = await createConversation(target, signal);
        if (created.status !== "ok") {
          setPhase(created.status);
          return;
        }
        const { conversation, notice } = created.value;
        setOptions([optionOf(conversation)]);
        setCurrent({ conversation, messages: [] });
        setOpenNotice(notice);
        setPhase("ready");
        return;
      }
      // 選択肢の書き出しは firstQuestionText から取る（CR-017）。
      setOptions(items.map(optionOf));
      // 一番新しい会話の発言だけを読んで出す（ホームの「メモの続き」から開いたときは、その会話）。
      if (chosen === null) {
        const newest = await fetchConversation(items[0].conversationId, signal);
        if (newest.status !== "ok") {
          setPhase(newest.status);
          return;
        }
        chosen = newest.value;
      }
      // 読むあいだに会話を選んだか作ったなら、そちらを出したままにする。
      if (selectionRef.current === selection) setCurrent(chosen);
      setPhase("ready");
      // 続きのページの会話も選べるよう、最後のページまで読む（DD-04 ページング）。
      let cursor = list.value.nextCursor;
      while (cursor !== null) {
        const next = await fetchConversations(
          target?.contentId ?? null,
          signal,
          cursor,
        );
        if (next.status !== "ok") {
          if (next.status === "failed") setError(CHAT_MESSAGES["MSG-019"]);
          break;
        }
        const added = next.value.items;
        setOptions((previous) => {
          const known = new Set(
            previous.map((option) => option.conversation.conversationId),
          );
          return [
            ...previous,
            ...added
              .filter((conversation) => !known.has(conversation.conversationId))
              .map(optionOf),
          ];
        });
        cursor = next.value.nextCursor;
      }
    };
    run().catch((caught: unknown) => {
      if (isAbortError(caught) || signal.aborted) return;
      setPhase("failed");
    });
    return () => controller.abort();
  }, [targetKey, initialConversationId]);

  // 続きを受けられないときに、作成中の応答が終わるまで `getConversation` で読み直す（DD-04 3.5）。
  const pollConversation = useCallback(
    async (id: number, messageId: number, signal: AbortSignal) => {
      // 読み直しで出した MSG-019 だけを、読めたときに消す。
      let shownError = false;
      try {
        while (!signal.aborted) {
          const result = await fetchConversation(id, signal);
          if (signal.aborted) return;
          if (result.status === "unauthorized") return;
          if (result.status === "ok") {
            if (shownError) setError(null);
            shownError = false;
            setCurrent(result.value);
            const stillWriting = result.value.messages.some(
              (message) =>
                message.messageId === messageId &&
                message.replyState === "writing",
            );
            if (!stillWriting) return;
          } else {
            setError(CHAT_MESSAGES["MSG-019"]);
            shownError = true;
          }
          await wait(DEFAULT_STREAM_RETRY_MS, signal);
        }
      } catch {
        // 止めた（AbortSignal）ときは何もしない。
      }
    },
    [],
  );

  // 作成中の応答の続きを受ける。
  const conversationId = current?.conversation.conversationId ?? null;
  const writingId =
    current?.messages.find(
      (message) => message.speaker === "ai" && message.replyState === "writing",
    )?.messageId ?? null;

  useEffect(() => {
    if (conversationId === null || writingId === null) return;
    const controller = new AbortController();
    const { signal } = controller;
    streamReply(
      writingId,
      {
        onReset: () => updateMessage(writingId, (m) => ({ ...m, bodyMd: "" })),
        onDelta: (delta) =>
          updateMessage(writingId, (m) => ({ ...m, bodyMd: m.bodyMd + delta })),
        onState: (event) =>
          updateMessage(writingId, (m) => ({
            ...m,
            replyState: event.replyState,
            notice: event.notice,
          })),
        onFailed: () => {
          // つなげないときは `getConversation` で読む（DD-04 3.5）。応答がまだ作成中なら、
          // 完了、失敗、中止になるまで、間を空けて読み直す。
          void pollConversation(conversationId, writingId, signal);
        },
        onUnauthorized: () => undefined,
      },
      signal,
    ).catch(() => undefined);
    return () => controller.abort();
  }, [conversationId, writingId, updateMessage, pollConversation]);

  // 出している会話の書き残しを読む（CR-032）。前の会話の書き残しは出さない。
  const captures =
    captureState.conversationId === conversationId ? captureState.items : [];
  const setCaptures = useCallback(
    (
      id: number,
      change: (previous: ConversationCapture[]) => ConversationCapture[],
    ) =>
      setCaptureState((state) => ({
        conversationId: id,
        items: change(state.conversationId === id ? state.items : []),
      })),
    [],
  );
  const waiting = waitsForHarness(captures);
  useEffect(() => {
    if (conversationId === null) return;
    const controller = new AbortController();
    const { signal } = controller;
    const load = async () => {
      const result = await fetchConversationCaptures(conversationId, signal);
      if (signal.aborted) return;
      if (result.status === "ok")
        setCaptures(conversationId, () => result.value);
    };
    // 開いたとき（と残した後）に読み、brain-harness を待っているあいだは間を空けて読み直す。
    const run = async () => {
      await load();
      while (waiting && !signal.aborted) {
        await wait(CAPTURE_POLL_MS, signal);
        await load();
      }
    };
    run().catch(() => undefined);
    return () => controller.abort();
  }, [conversationId, captureReload, waiting, setCaptures]);

  // メモの続きを言い直したら、その書き残しの続きを置き換える。
  const replaceFollowup = useCallback(
    (next: MemoFollowup) =>
      setCaptureState((state) => ({
        ...state,
        items: state.items.map((capture) =>
          capture.captureId === next.captureId
            ? { ...capture, followup: next }
            : capture,
        ),
      })),
    [],
  );

  // A02: 前の会話を選ぶ。
  async function selectConversation(id: number) {
    setError(null);
    setOpenNotice(null);
    const selection = ++selectionRef.current;
    try {
      const result = await fetchConversation(id, unmountRef.current.signal);
      // 後から別の会話を選んだか作ったなら、この結果は出さない。
      if (selection !== selectionRef.current) return;
      if (result.status === "ok") setCurrent(result.value);
      else if (result.status === "failed") setError(CHAT_MESSAGES["MSG-019"]);
    } catch (caught) {
      if (selection !== selectionRef.current) return;
      if (!isAbortError(caught)) setError(CHAT_MESSAGES["MSG-019"]);
    }
  }

  // A03: 今の対象で新しい会話を作る。
  async function startConversation() {
    if (creatingRef.current) return;
    creatingRef.current = true;
    setCreating(true);
    setError(null);
    const selection = ++selectionRef.current;
    try {
      const result = await createConversation(
        target,
        unmountRef.current.signal,
      );
      if (result.status === "ok") {
        const { conversation, notice } = result.value;
        setOptions((previous) => [optionOf(conversation), ...previous]);
        // 作るあいだに別の会話を選んだなら、選んだ会話を出したままにする。
        if (selection === selectionRef.current) {
          setCurrent({ conversation, messages: [] });
          setOpenNotice(notice);
        }
        setPhase("ready");
      } else if (result.status === "failed") {
        setError(CHAT_MESSAGES["MSG-019"]);
      }
    } catch (caught) {
      if (!isAbortError(caught)) setError(CHAT_MESSAGES["MSG-019"]);
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  }

  // A09: 書き残す（CR-031）。AI に渡さない。
  async function sendCapture(kind: CaptureKind, body: string) {
    if (sendingRef.current) return;
    setError(null);
    if (body === "") {
      setError(CHAT_MESSAGES["MSG-055"].replace("{コマンド}", kind));
      return;
    }
    const captureTarget = current?.conversation.target ?? target;
    if (kind === "memo" && captureTarget === null) {
      setError(CHAT_MESSAGES["MSG-054"]);
      return;
    }
    sendingRef.current = true;
    setSending(true);
    try {
      const captureConversationId = current?.conversation.conversationId;
      const result = await postCapture(
        {
          kind,
          text: body,
          ...(captureTarget === null ? {} : { target: captureTarget }),
          ...(captureConversationId === undefined
            ? {}
            : { conversationId: captureConversationId }),
        },
        unmountRef.current.signal,
      );
      if (result.status === "ok") {
        // すぐ出し、続き（`/memo` の候補待ち）は読み直して出す。
        if (captureConversationId !== undefined) {
          setCaptures(captureConversationId, (previous) => [
            ...previous,
            { ...result.value, followup: null },
          ]);
        }
        setCaptureReload((count) => count + 1);
        setText("");
      } else if (result.status === "memo_without_content") {
        setError(CHAT_MESSAGES["MSG-054"]);
      } else if (result.status === "rejected") {
        setError(CHAT_MESSAGES["MSG-019"]);
      } else if (result.status === "failed") {
        setError(CHAT_MESSAGES["MSG-056"]);
      }
    } catch (caught) {
      if (!isAbortError(caught)) setError(CHAT_MESSAGES["MSG-056"]);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  // A04: 質問を送る。
  async function send() {
    const command = parseCaptureCommand(text);
    if (command !== null) {
      await sendCapture(command.kind, command.text);
      return;
    }
    if (current === null || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError(null);
    const id = current.conversation.conversationId;
    try {
      const result = await postQuestion(id, text, unmountRef.current.signal);
      if (result.status === "accepted") {
        const { question } = result;
        setCurrent((detail) =>
          detail === null || detail.conversation.conversationId !== id
            ? detail
            : {
                ...detail,
                conversation: {
                  ...detail.conversation,
                  lastSpokenAt: question.sentAt,
                },
                messages: [...detail.messages, question, result.reply],
              },
        );
        // 選択肢（O02）の、最初の質問の書き出しと最後に話した日時を変える。
        setOptions((previous) =>
          previous.map((option) =>
            option.conversation.conversationId === id
              ? {
                  conversation: {
                    ...option.conversation,
                    lastSpokenAt: question.sentAt,
                  },
                  snippet: option.snippet ?? snippetOf(question.bodyMd),
                }
              : option,
          ),
        );
        setText("");
      } else if (result.status === "reply_in_progress") {
        // 質問の文は欄に残し、作成中の応答を見せる（DD-04 3.4）。
        const { reply } = result;
        setCurrent((detail) => {
          if (detail === null || detail.conversation.conversationId !== id) {
            return detail;
          }
          const known = detail.messages.some(
            (message) => message.messageId === reply.messageId,
          );
          return {
            ...detail,
            messages: known
              ? detail.messages.map((message) =>
                  message.messageId === reply.messageId
                    ? { ...message, replyState: reply.replyState }
                    : message,
                )
              : [...detail.messages, reply],
          };
        });
      } else if (result.status === "failed") {
        setError(CHAT_MESSAGES["MSG-019"]);
      }
    } catch (caught) {
      if (!isAbortError(caught)) setError(CHAT_MESSAGES["MSG-019"]);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  // A05〜A07: 送り直す、止める、やめる。
  async function act(message: ChatMessage, action: ReplyAction) {
    const { messageId } = message;
    if (pendingRef.current.has(messageId)) return;
    pendingRef.current.add(messageId);
    setPending(new Set(pendingRef.current));
    setError(null);
    try {
      const result = await postReplyAction(
        messageId,
        action,
        unmountRef.current.signal,
      );
      if (result.status === "ok") {
        const next = result.value;
        updateMessage(messageId, (local) =>
          // 作成中のまま（止める求めを受けた）なら、本文は続きで受けるので、受けた本文を残す。
          local.replyState === "writing" && next.replyState === "writing"
            ? { ...local, notice: next.notice ?? null }
            : next,
        );
      } else if (result.status === "failed") {
        setError(CHAT_MESSAGES["MSG-019"]);
      }
    } catch (caught) {
      if (!isAbortError(caught)) setError(CHAT_MESSAGES["MSG-019"]);
    } finally {
      pendingRef.current.delete(messageId);
      setPending(new Set(pendingRef.current));
    }
  }

  function changeText(event: ChangeEvent<HTMLTextAreaElement>) {
    const value = event.target.value;
    // 上限を超えたら入れられない（BD-03 SCR-006-I01。文字で数える）。
    setText(
      countChars(value) > QUESTION_MAX_CHARS
        ? [...value].slice(0, QUESTION_MAX_CHARS).join("")
        : value,
    );
  }

  if (phase === "unauthorized") return null;

  const conversation = current?.conversation ?? null;
  const isCommand = parseCaptureCommand(text) !== null;
  // 書き残しは会話を使わないので、作成中の応答があっても送れる。
  const canSend =
    text !== "" &&
    !sending &&
    (isCommand || (current !== null && writingId === null));
  // O05: 欄の文が `/` で始まり空白を含まないあいだ、打った文字に合うコマンドを出す。
  const suggestions = /^\/\S*$/.test(text)
    ? CAPTURE_COMMANDS.filter((command) => `/${command.kind}`.startsWith(text))
    : [];

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-hud-line">
        {conversation !== null && conversation.target !== null && (
          <QuestionTargetBadge
            kind={conversation.target.kind}
            label={targetLabelOf(conversation)}
          />
        )}
        <div className="flex items-center gap-2 px-3 pb-2">
          <select
            aria-label="前の会話"
            value={conversation?.conversationId ?? ""}
            disabled={options.length === 0}
            onChange={(event) =>
              void selectConversation(Number(event.target.value))
            }
            className="min-h-11 min-w-0 flex-1 truncate rounded-lg border border-hud-line bg-hud-field px-2 text-sm text-hud-text"
          >
            {options.map((option) => (
              <option
                key={option.conversation.conversationId}
                value={option.conversation.conversationId}
              >
                {`${option.snippet ?? "新しい会話"}（${formatDateTime(
                  option.conversation.lastSpokenAt,
                  thisYear,
                )}）`}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void startConversation()}
            disabled={creating || phase === "loading"}
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-hud border border-hud-line px-3 text-sm disabled:opacity-50"
          >
            新しい会話
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {phase === "loading" && (
          <p role="status" className="py-6 text-center text-sm text-hud-muted">
            読み込み中
          </p>
        )}
        {phase === "failed" && (
          <EmptyState message={CHAT_MESSAGES["MSG-019"]} />
        )}
        {phase === "ready" && openNotice !== null && (
          <p role="status" className="py-2 text-sm text-hud-muted">
            {CHAT_MESSAGES[openNotice]}
          </p>
        )}
        {phase === "ready" && current !== null && (
          <ol className="flex flex-col gap-2">
            {timelineOf(current.messages, captures).map((entry) =>
              entry.type === "message" ? (
                <MessageItem
                  key={`m${entry.message.messageId}`}
                  message={entry.message}
                  thisYear={thisYear}
                  pending={pending.has(entry.message.messageId)}
                  onAction={(action) => void act(entry.message, action)}
                />
              ) : (
                <CaptureItem
                  key={`c${entry.capture.captureId}`}
                  capture={entry.capture}
                  thisYear={thisYear}
                  onFollowupChange={replaceFollowup}
                />
              ),
            )}
          </ol>
        )}
      </div>

      <form
        className="border-t border-hud-line p-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSend) void send();
        }}
      >
        {error !== null && (
          <p role="alert" className="pb-2 text-sm text-hud-warn">
            {error}
          </p>
        )}
        {suggestions.length > 0 && (
          <ul aria-label="コマンドの候補" className="flex flex-col gap-1 pb-2">
            {suggestions.map((command) => (
              <li key={command.kind}>
                <button
                  type="button"
                  onClick={() => setText(`/${command.kind} `)}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg border border-hud-line bg-hud-field px-3 text-left text-sm"
                >
                  <span className="font-bold text-hud-amber">
                    /{command.kind}
                  </span>
                  <span className="text-hud-muted">{command.hint}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-end gap-2">
          <textarea
            aria-label="質問"
            value={text}
            onChange={changeText}
            rows={2}
            className="min-h-11 min-w-0 flex-1 resize-none rounded-lg border border-hud-line bg-hud-field p-2 text-base text-hud-text"
          />
          <button
            type="submit"
            disabled={!canSend}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-hud border border-hud-line px-3 text-sm disabled:opacity-50"
          >
            送る
          </button>
        </div>
      </form>
    </div>
  );
}

function MessageItem({
  message,
  thisYear,
  pending,
  onAction,
}: {
  message: ChatMessage;
  thisYear: number;
  pending: boolean;
  onAction: (action: ReplyAction) => void;
}) {
  const isAi = message.speaker === "ai";
  const notice = isAi ? noticeTextOf(message) : null;
  return (
    <li
      data-testid={isAi ? "ai-message" : "owner-message"}
      className={`max-w-bubble rounded-hud px-2.5 py-2 text-sm ${
        isAi ? "self-start bg-hud-veil" : "self-end bg-hud-amber/15"
      }`}
    >
      <p className="pb-1 text-xs text-hud-muted">
        {isAi ? "AI" : "本人"}　{formatDateTime(message.sentAt, thisYear)}
      </p>
      <ReceivedText markdown={message.bodyMd} />
      {isAi && message.replyState === "writing" && (
        <p
          role="status"
          aria-busy="true"
          className="pt-1 text-xs text-hud-muted"
        >
          応答を作成中
        </p>
      )}
      {notice !== null && (
        <p
          role={message.replyState === "failed" ? "alert" : "status"}
          className={`pt-1 text-xs ${
            message.replyState === "failed" ? "text-hud-warn" : "text-hud-muted"
          }`}
        >
          {notice}
        </p>
      )}
      {isAi && (
        <div className="flex gap-2 pt-1">
          {message.replyState === "writing" && (
            <ActionButton
              label="止める"
              disabled={pending}
              onClick={() => onAction("stop")}
            />
          )}
          {(message.replyState === "failed" ||
            message.replyState === "cancelled") && (
            <ActionButton
              label="送り直す"
              disabled={pending}
              onClick={() => onAction("retry")}
            />
          )}
          {message.replyState === "failed" && (
            <ActionButton
              label="やめる"
              disabled={pending}
              onClick={() => onAction("dismiss")}
            />
          )}
        </div>
      )}
    </li>
  );
}

type TimelineEntry =
  | { type: "message"; at: string; message: ChatMessage }
  | { type: "capture"; at: string; capture: ConversationCapture };

// 発言と書き残しを、送った日時と書いた日時の順に並べる（同じ日時なら発言が先）。
function timelineOf(
  messages: ChatMessage[],
  captures: ConversationCapture[],
): TimelineEntry[] {
  const entries: TimelineEntry[] = [
    ...messages.map((message) => ({
      type: "message" as const,
      at: message.sentAt,
      message,
    })),
    ...captures.map((capture) => ({
      type: "capture" as const,
      at: capture.createdAt,
      capture,
    })),
  ];
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) =>
      a.entry.at === b.entry.at
        ? a.index - b.index
        : a.entry.at < b.entry.at
          ? -1
          : 1,
    )
    .map(({ entry }) => entry);
}

// O06: 残した書き残し。AI の応答と見分けられるよう、枠と印を変える（CR-031）。
// `/memo` には、その下にメモの続き（O07〜O11）を出す（CR-032）。
function CaptureItem({
  capture,
  thisYear,
  onFollowupChange,
}: {
  capture: ConversationCapture;
  thisYear: number;
  onFollowupChange: (next: MemoFollowup) => void;
}) {
  return (
    <li
      data-testid="capture-item"
      className={`self-end rounded-hud border border-dashed border-hud-amber/60 px-2.5 py-2 text-sm ${
        capture.followup === null ? "max-w-bubble" : "w-full max-w-bubble"
      }`}
    >
      <p className="pb-1 text-xs text-hud-muted">
        残した（/{capture.kind}・{CAPTURE_LABELS[capture.kind]}）　
        {formatDateTime(capture.createdAt, thisYear)}
      </p>
      <p className="whitespace-pre-wrap">{capture.text}</p>
      {capture.contentTitle !== null && (
        <p className="pt-1 text-xs text-hud-muted">
          開いていた内容: {capture.contentTitle}
        </p>
      )}
      {capture.followup !== null && (
        <MemoFollowupBlock
          item={capture.followup}
          onChange={onFollowupChange}
        />
      )}
    </li>
  );
}

function ActionButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-hud border border-hud-line px-3 text-sm disabled:opacity-50"
    >
      {label}
    </button>
  );
}
