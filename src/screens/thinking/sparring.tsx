"use client";

import { useEffect, useRef, useState } from "react";
import {
  THINKING_TIMER,
  THINKING_TURN_MAX_CHARS,
  type ThinkingDetail,
  type ThinkingTimer,
} from "../../contracts/thinking";
import { ReceivedText } from "../../ui/received-text";
import { SPARRING_TEXTS, aiFailedText, clockText } from "./messages";

// 壁打ちの回の部品（SCR-020。CR-046。教養×Thinking 統合設計 3「時間の扱い」「AI の役」）。
// - 時計: お題を開いてから数えた秒（サーバの値）に、受け取ってからの秒を足して出す。残り時間は 20分からの引き算、
//   20分を過ぎたら「+3分」。16分で「そろそろ v2」、20分で音（と振動）で知らせる。打ち切りはしない。
//   最後の入力から10分たったら、最後の入力の時刻で止まったとみなして出す（サーバも同じ決まりで数える）。
// - 発言の記録: 本人と AI の発言を古い順に出す。AI の発言を待つ間は入力できない。30分を過ぎたら入力を閉じる。

const MINUTE = 60;
const buttonClass =
  "min-h-11 shrink-0 whitespace-nowrap rounded-full border border-hud-line px-4 text-sm disabled:opacity-50";

export interface TimerView {
  state: ThinkingTimer["state"];
  counted: number;
}

// 今の時計の値。`receivedAt` は詳細を受け取った端末の時刻（ミリ秒）。
export function timerView(
  timer: ThinkingTimer,
  receivedAt: number,
  now: number,
): TimerView {
  if (timer.state !== "running") {
    return { state: timer.state, counted: timer.countedSeconds };
  }
  const serverNow = Date.parse(timer.serverNow);
  const sinceLast = (serverNow - Date.parse(timer.lastActivityAt)) / 1000;
  const passed = Math.max(0, (now - receivedAt) / 1000);
  const idleIn = THINKING_TIMER.idleMinutes * MINUTE - sinceLast;
  if (passed >= idleIn) {
    // サーバと同じく、最後の入力の時刻で止まったとみなす。
    return {
      state: "idle",
      counted: Math.max(0, timer.countedSeconds - Math.max(0, sinceLast)),
    };
  }
  return { state: "running", counted: timer.countedSeconds + passed };
}

// 20分の知らせの音。鳴らせなければ何もしない。
function chime(): void {
  try {
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (AudioCtor !== undefined) {
      const context = new AudioCtor();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = 880;
      gain.gain.value = 0.12;
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.6);
    }
    navigator.vibrate?.(300);
  } catch {
    // 音を出せない端末では、画面の知らせだけにする。
  }
}

export function SparringTimer({
  date,
  timer,
  receivedAt,
  pending,
  onPause,
  onResume,
}: {
  date: string;
  timer: ThinkingTimer;
  receivedAt: number;
  pending: boolean;
  onPause: () => void;
  onResume: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (timer.state !== "running") return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timer.state]);
  const view = timerView(timer, receivedAt, Math.max(now, receivedAt));
  const target = THINKING_TIMER.targetMinutes * MINUTE;
  const over = view.counted >= target;
  // 20分をこの画面で越えたときに1回だけ鳴らす（開いた時点で越えていれば鳴らさない）。
  const startedUnder = useRef<{ date: string; under: boolean } | null>(null);
  const chimed = useRef<string | null>(null);
  useEffect(() => {
    if (startedUnder.current?.date !== date) {
      startedUnder.current = { date, under: !over };
      return;
    }
    if (
      over &&
      view.state === "running" &&
      startedUnder.current.under &&
      chimed.current !== date
    ) {
      chimed.current = date;
      chime();
    }
  }, [over, view.state, date]);

  const remaining = over
    ? `+${Math.floor((view.counted - target) / MINUTE)}分`
    : `残り ${clockText(Math.ceil(target - view.counted))}`;
  const nudge =
    view.counted >= THINKING_TIMER.nudgeMinutes * MINUTE && !over
      ? SPARRING_TEXTS.nudge
      : null;
  const stoppedLabel =
    view.state === "paused"
      ? SPARRING_TEXTS.paused
      : view.state === "idle"
        ? SPARRING_TEXTS.idle
        : null;
  if (timer.state === "stopped") return null;
  return (
    <section
      aria-label="時計"
      className="sticky top-0 z-10 -mx-4 -mt-4 flex flex-col gap-1 rounded-t-hud border-b border-hud-line bg-hud-field px-4 py-2"
    >
      <div className="flex items-center gap-2 min-[481px]:gap-3">
        <p
          role="timer"
          aria-label="残り時間"
          className={`whitespace-nowrap text-xl font-bold tabular-nums ${over ? "text-hud-warn" : ""}`}
        >
          {remaining}
        </p>
        <span className="whitespace-nowrap text-xs text-hud-muted max-[480px]:hidden">
          考えた時間 {clockText(view.counted)}
        </span>
        {nudge !== null && (
          <span
            role="status"
            className="whitespace-nowrap rounded-full border border-hud-amber px-2 py-0.5 text-xs text-hud-amber"
          >
            {nudge}
          </span>
        )}
        <span className="flex-1" />
        {view.state === "running" ? (
          <button
            type="button"
            className={buttonClass}
            disabled={pending}
            onClick={onPause}
          >
            中断
          </button>
        ) : (
          <button
            type="button"
            className={buttonClass}
            disabled={pending}
            onClick={onResume}
          >
            再開
          </button>
        )}
      </div>
      {stoppedLabel !== null && (
        <p role="status" className="text-xs text-hud-muted">
          {stoppedLabel}
        </p>
      )}
      {over && view.state === "running" && (
        <p role="alert" className="text-xs text-hud-warn">
          {SPARRING_TEXTS.over20}
        </p>
      )}
    </section>
  );
}

export function SparringLog({
  detail,
  receivedAt,
  pending,
  onSend,
  onRetry,
  onTyping,
  onWriteV2,
  writingV2,
}: {
  detail: ThinkingDetail;
  receivedAt: number;
  pending: boolean;
  onSend: (text: string) => Promise<boolean>;
  onRetry: () => void;
  onTyping: () => void;
  onWriteV2: () => void;
  writingV2: boolean;
}) {
  const [text, setText] = useState("");
  const waiting = detail.turns.some(
    (turn) => turn.speaker === "ai" && turn.at === null,
  );
  const failed = detail.turns.some(
    (turn) =>
      turn.speaker === "ai" && turn.at === null && turn.state === "failed",
  );
  // 30分を過ぎたら入力を閉じる（画面の時計と同じ数え方。サーバも 409 で断る）。
  const [now, setNow] = useState(() => Date.now());
  const timerState = detail.timer?.state ?? null;
  useEffect(() => {
    if (timerState !== "running") return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timerState]);
  const counted =
    detail.timer === null
      ? 0
      : timerView(detail.timer, receivedAt, Math.max(now, receivedAt)).counted;
  const closed = counted >= THINKING_TIMER.stopMinutes * MINUTE;
  return (
    <section aria-label="壁打ち" className="flex flex-col gap-3">
      <h3 className="font-bold">壁打ち</h3>
      <ol className="flex flex-col gap-2">
        {detail.turns.map((turn) => (
          <li
            key={turn.seq}
            className={
              turn.speaker === "ai"
                ? "mr-8 rounded-hud border border-hud-line px-3 py-2"
                : "ml-8 rounded-hud border border-hud-amber/60 bg-hud-field px-3 py-2"
            }
          >
            <p className="text-xs text-hud-muted">
              {turn.speaker === "ai" ? "AI" : "あなた"}
            </p>
            {turn.text !== "" && (
              <div className="whitespace-pre-wrap">
                {turn.speaker === "ai" ? (
                  <ReceivedText markdown={turn.text} />
                ) : (
                  turn.text
                )}
              </div>
            )}
            {turn.speaker === "ai" && turn.at === null && !failed && (
              <p role="status" className="text-sm text-hud-muted">
                AI が考えています
              </p>
            )}
          </li>
        ))}
      </ol>
      {failed && (
        <div className="flex flex-col gap-2">
          <p role="alert" className="text-sm text-hud-warn">
            {aiFailedText("AI の発言")}
          </p>
          <button
            type="button"
            className={buttonClass}
            disabled={pending}
            onClick={onRetry}
          >
            送り直す
          </button>
        </div>
      )}
      {closed ? (
        <p role="status" className="text-sm text-hud-warn">
          {SPARRING_TEXTS.stopped30}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <textarea
            aria-label="壁打ちの発言"
            value={text}
            rows={3}
            maxLength={THINKING_TURN_MAX_CHARS}
            onChange={(event) => {
              setText(event.target.value);
              onTyping();
            }}
            className="w-full rounded border border-hud-line bg-hud-field px-3 py-2 text-base"
          />
          <button
            type="button"
            className={buttonClass}
            disabled={pending || waiting || text.trim() === ""}
            onClick={() => {
              void onSend(text).then((ok) => {
                if (ok) setText("");
              });
            }}
          >
            送る
          </button>
        </div>
      )}
      {!writingV2 && (
        <button
          type="button"
          className={`${buttonClass} border-hud-amber`}
          onClick={onWriteV2}
        >
          直した答えを書く
        </button>
      )}
    </section>
  );
}

// v2 の後の AI のまとめ（会話の最後の発言。CR-048。2026-12-17 本人「最後のまとめが会話の中で行われるイメージ」）。
// まとめがあれば、別の欄の今日の本質の代わりに、AI の発言の形で直した答えの下に出す。
// まとめが無い回（CR-048 の前の回）と、まとめを作れなかった回は、今までどおり今日の本質を出す。
export function SummarySection({
  detail,
  pending,
  onRetry,
}: {
  detail: ThinkingDetail;
  pending: boolean;
  onRetry: () => void;
}) {
  const summary = detail.turns.find((turn) => turn.summary === true) ?? null;
  const essence =
    detail.essenceMd === null ? null : (
      <EssenceSection markdown={detail.essenceMd} />
    );
  if (summary === null) return essence;
  const failed = summary.at === null && summary.state === "failed";
  return (
    <>
      <section
        aria-label="今日のまとめ"
        className="mr-8 flex flex-col gap-2 rounded-hud border border-hud-amber/60 px-3 py-3"
      >
        <p className="text-xs text-hud-muted">AI（今日のまとめ）</p>
        {summary.text !== "" && <ReceivedText markdown={summary.text} />}
        {summary.at === null && !failed && (
          <p role="status" className="text-sm text-hud-muted">
            {SPARRING_TEXTS.summaryWriting}
          </p>
        )}
        {failed && (
          <div className="flex flex-col gap-2">
            <p role="alert" className="text-sm text-hud-warn">
              {aiFailedText("今日のまとめ")}
            </p>
            <button
              type="button"
              className={buttonClass}
              disabled={pending}
              onClick={onRetry}
            >
              送り直す
            </button>
          </div>
        )}
      </section>
      {failed && essence}
    </>
  );
}

// v2 の後の今日の本質（v2 の確定の前は API が返さない）。
export function EssenceSection({ markdown }: { markdown: string }) {
  return (
    <section
      aria-label="今日の本質"
      className="flex flex-col gap-2 rounded-hud border border-hud-amber/60 px-3 py-3"
    >
      <h3 className="font-bold">今日の本質</h3>
      <ReceivedText markdown={markdown} />
    </section>
  );
}
