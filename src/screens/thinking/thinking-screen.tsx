"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchThinking,
  fetchThinkingList,
  openThinking,
  postThinkingTimer,
  postThinkingTurn,
  putThinkingAnswer,
  putThinkingWeakness,
  retryThinkingRun,
  type ThinkingResult,
} from "../../client/thinking";
import type {
  ThinkingDetail,
  ThinkingList,
  ThinkingSummary,
} from "../../contracts/thinking";
import { THINKING_WEAKNESS_MAX_CHARS } from "../../contracts/thinking";
import { type BottomNotice, BottomNotices } from "../../ui/bottom-notices";
import { ConfirmPanel } from "../../ui/confirm-panel";
import { EmptyState } from "../../ui/empty-state";
import { formatListDate } from "../../ui/list-date";
import { ReceivedText } from "../../ui/received-text";
import {
  CONFIDENCE_CHOICES,
  THINKING_KIND_LABELS,
  THINKING_MESSAGES,
  THINKING_STATUS_LABELS,
  aiFailedText,
  failedText,
} from "./messages";
import { SparringLog, SparringTimer, SummarySection } from "./sparring";

// SCR-020 Thinking（DD-01 M46。BD-03 SCR-020、BD-02 FN-061〜FN-063。CR-038）。
// - 開いたら一覧（`listThinking`）を読み、今日のお題、持ち越し（今日より前で完了していない）、過去（完了した）に分ける。
//   今日のお題が無ければ、いちばん新しい持ち越しを選ぶ（A01）。選んだお題を開くと `openThinking` を呼ぶ（A02）。
// - 1本道の段: v1（答えと確信度）→ 証拠パックと反論 → v2 → 評価 → 弱点1行。確定した段は読むだけ。
//   先の段は前の段が終わるまで出さない（RD-03 R54）。確定の前に MSG-073 で確かめる（Q-149 の答え）。
// - 反論か評価の実行が待ちか処理中なら、2秒ごとに読み直して届いた分を出す。失敗は MSG-074 と「送り直す」（A06）。
// - 409 は MSG-076 を出して読み直す。ほかの失敗は MSG-003。チャットの入口は置かない（Q-145 の答え）。
// 壁打ちの回（CR-046。お題に壁打ち役の指示があるとき）:
//   v1 → 時計と壁打ち（何往復でも）→「v2 を書く」→ v2 → AI の今日のまとめ（会話の最後の発言。CR-048。
//   まとめが無い回と作れなかった回は今日の本質）→ 弱点1行（AI の案）。評価の段は無い。
//   入力中は1分に1回まで時計に知らせ、無入力の10分の判定を延ばす。
// 前の日の採点はページのいちばん下に折りたたんで置く（CR-046）。これまでの Essence の記録へ移る道も置く。

export const THINKING_POLL_MS = 2000;

function timeMinutes(seconds: number | undefined): number {
  return Math.floor((seconds ?? 0) / 60);
}
// 入力中の知らせの間隔（ミリ秒）。
export const THINKING_ACTIVITY_MS = 60 * 1000;

const buttonClass =
  "min-h-11 rounded-full border border-hud-line px-4 text-sm disabled:opacity-50";

function thisYearInJapan(now: Date): number {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).getUTCFullYear();
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

type Phase = "loading" | "ready" | "failed" | "unauthorized";

function AnswerForm({
  label,
  disabled,
  onConfirm,
  onTyping,
}: {
  label: string;
  disabled: boolean;
  onConfirm: (text: string, confidence: number) => void;
  onTyping?: () => void;
}) {
  const [text, setText] = useState("");
  const [confidence, setConfidence] = useState<number | null>(null);
  const ready = text.trim() !== "" && confidence !== null;
  return (
    <div className="flex flex-col gap-2">
      <textarea
        aria-label={label}
        value={text}
        rows={5}
        maxLength={4000}
        onChange={(event) => {
          setText(event.target.value);
          onTyping?.();
        }}
        className="w-full rounded border border-hud-line bg-hud-field px-3 py-2 text-base"
      />
      <label className="flex items-center gap-2 text-sm">
        確信度
        <select
          aria-label={`${label}の確信度`}
          value={confidence === null ? "" : String(confidence)}
          onChange={(event) =>
            setConfidence(
              event.target.value === "" ? null : Number(event.target.value),
            )
          }
          className="min-h-11 rounded border border-hud-line bg-hud-field px-2"
        >
          <option value="">選ぶ</option>
          {CONFIDENCE_CHOICES.map((value) => (
            <option key={value} value={value}>
              {value}%
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className={buttonClass}
        disabled={!ready || disabled}
        aria-busy={disabled}
        onClick={() => {
          if (confidence !== null) onConfirm(text, confidence);
        }}
      >
        確定
      </button>
    </div>
  );
}

function LockedAnswer({
  label,
  step,
}: {
  label: string;
  step: NonNullable<ThinkingDetail["v1"]>;
}) {
  return (
    <div className="rounded-hud border border-hud-line px-3 py-2">
      <p className="text-xs text-hud-muted">
        {label}（確信度 {step.confidence}%。確定済み）
      </p>
      <p className="whitespace-pre-wrap">{step.text}</p>
    </div>
  );
}

function AiStep({
  title,
  ai,
  failedMessage,
  pending,
  onRetry,
}: {
  title: string;
  ai: ThinkingDetail["adversary"];
  failedMessage: string;
  pending: boolean;
  onRetry: () => void;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="font-bold">{title}</h3>
      {ai.text !== "" && <ReceivedText markdown={ai.text} />}
      {ai.doneAt === null &&
        (ai.state === "failed" ? (
          <div className="flex flex-col gap-2">
            <p role="alert" className="text-sm text-hud-warn">
              {failedMessage}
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
        ) : (
          <p role="status" className="text-sm text-hud-muted">
            {title}を作っています
          </p>
        ))}
    </section>
  );
}

export function ThinkingScreen() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [list, setList] = useState<ThinkingList | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetailState] = useState<ThinkingDetail | null>(null);
  // 詳細を受け取った端末の時刻（時計の表示に使う）。
  const [receivedAt, setReceivedAt] = useState(0);
  // 詳細を置き換えた回数。入力中の知らせの応答が、その後の確定などの応答を古い値で戻さないために使う。
  const detailVersion = useRef(0);
  const setDetail = useCallback((value: ThinkingDetail) => {
    detailVersion.current += 1;
    setDetailState(value);
    setReceivedAt(Date.now());
  }, []);
  const [writingV2, setWritingV2] = useState(false);
  const lastActivityPing = useRef(0);
  const [confirm, setConfirm] = useState<{
    step: "v1" | "v2";
    text: string;
    confidence: number;
  } | null>(null);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const [weakness, setWeakness] = useState<string | null>(null);
  const [notices, setNotices] = useState<BottomNotice[]>([]);
  const thisYear = thisYearInJapan(new Date());

  const showError = (text: string) =>
    setNotices([{ id: "thinking", kind: "error", text }]);

  const applyList = useCallback((result: ThinkingResult<ThinkingList>) => {
    if (result.status === "unauthorized") return setPhase("unauthorized");
    if (result.status !== "ok") return setPhase("failed");
    setList(result.value);
    setPhase("ready");
    setSelected((previous) => {
      if (previous !== null) return previous;
      const { today, items } = result.value;
      const todayItem = items.find((item) => item.date === today);
      const carry = items.find(
        (item) => item.date < today && item.status !== "done",
      );
      return (todayItem ?? carry ?? null)?.date ?? null;
    });
  }, []);
  const loadList = useCallback(
    () => fetchThinkingList().then(applyList),
    [applyList],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchThinkingList(controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) applyList(result);
      },
      (error: unknown) => {
        if (!controller.signal.aborted && !isAbortError(error)) {
          setPhase("failed");
        }
      },
    );
    return () => controller.abort();
  }, [applyList]);

  // 選んだお題を開く（A02）。初めて開いた日時を残す。
  useEffect(() => {
    if (selected === null) return;
    let cancelled = false;
    openThinking(selected).then(
      (result) => {
        if (cancelled) return;
        if (result.status === "ok") {
          setDetail(result.value);
          setWeakness(null);
          setWritingV2(false);
        } else if (result.status !== "unauthorized") {
          showError(THINKING_MESSAGES["MSG-019"]);
        }
      },
      () => {
        if (!cancelled) showError(THINKING_MESSAGES["MSG-019"]);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [selected, setDetail]);

  // 反論か評価か壁打ちの AI の発言か弱点1行の案が待ちか処理中なら、2秒ごとに読み直す。
  const active = (state: string | null) =>
    state === "queued" || state === "running";
  const running =
    detail !== null &&
    ([detail.adversary, detail.evaluation, detail.weaknessAi].some(
      (ai) => ai.doneAt === null && active(ai.state),
    ) ||
      detail.turns.some(
        (turn) =>
          turn.speaker === "ai" && turn.at === null && active(turn.state),
      ));
  useEffect(() => {
    if (!running || detail === null) return;
    const date = detail.date;
    const timer = setInterval(() => {
      fetchThinking(date).then(
        (result) => {
          if (result.status === "ok") setDetail(result.value);
        },
        () => undefined,
      );
    }, THINKING_POLL_MS);
    return () => clearInterval(timer);
  }, [running, detail, setDetail]);

  // 入力中の知らせ（壁打ちの回の v2 の前。1分に1回まで。失敗しても知らせない）。
  const onTyping = () => {
    if (
      detail === null ||
      detail.mode !== "sparring" ||
      detail.v2 !== null ||
      detail.timer === null
    ) {
      return;
    }
    const now = Date.now();
    if (now - lastActivityPing.current < THINKING_ACTIVITY_MS) return;
    lastActivityPing.current = now;
    const date = detail.date;
    const version = detailVersion.current;
    void postThinkingTimer(date, "activity").then(
      (result) => {
        // 送った後にほかの応答で詳細が変わっていれば、この応答は古いので使わない。
        if (
          result.status === "ok" &&
          result.value.date === date &&
          detailVersion.current === version
        ) {
          setDetail(result.value);
        }
      },
      () => undefined,
    );
  };

  async function apply(
    action: () => Promise<ThinkingResult<ThinkingDetail>>,
    operation: "確定" | "送り直す" | "送信" | "操作",
  ): Promise<boolean> {
    if (pendingRef.current) return false;
    pendingRef.current = true;
    setPending(true);
    let result: ThinkingResult<ThinkingDetail>;
    try {
      result = await action();
    } catch {
      result = { status: "failed" };
    }
    pendingRef.current = false;
    setPending(false);
    if (result.status === "ok") {
      setDetail(result.value);
      setNotices([]);
      void loadList().catch(() => undefined);
      return true;
    } else if (result.status === "conflict") {
      showError(THINKING_MESSAGES["MSG-076"]);
      if (detail !== null) {
        const reloaded = await fetchThinking(detail.date).catch(() => null);
        if (reloaded?.status === "ok") setDetail(reloaded.value);
      }
    } else if (result.status !== "unauthorized") {
      showError(failedText(operation));
    }
    return false;
  }

  if (phase === "unauthorized") return null;
  if (phase === "loading") {
    return (
      <p role="status" className="py-8 text-center text-sm text-hud-muted">
        読み込み中
      </p>
    );
  }
  if (phase === "failed" || list === null) {
    return <EmptyState message={THINKING_MESSAGES["MSG-019"]} />;
  }

  const today = list.items.find((item) => item.date === list.today) ?? null;
  const carryovers = list.items.filter(
    (item) => item.date < list.today && item.status !== "done",
  );
  const past = list.items.filter((item) => item.status === "done");
  const dateLabel = (date: string) => formatListDate(date, thisYear);
  const summaryLine = (item: ThinkingSummary) =>
    `${THINKING_KIND_LABELS[item.kind]}・${THINKING_STATUS_LABELS[item.status]}`;
  const weaknessValue = weakness ?? detail?.weaknessDraft ?? "";
  // 壁打ちの記録（v2 の後の AI のまとめは、直した答えの下に別に出すので除く。CR-048）。
  const talk = detail?.turns.filter((turn) => turn.summary !== true) ?? [];
  const sparring = detail?.mode === "sparring";

  return (
    <div className="mx-auto flex max-w-[720px] flex-col gap-5 px-4 pt-2 pb-12">
      <section aria-label="今日のお題" className="flex flex-col gap-2">
        <h2 className="text-sm text-hud-muted">今日 {dateLabel(list.today)}</h2>
        {today !== null ? (
          <button
            type="button"
            aria-pressed={selected === today.date}
            onClick={() => setSelected(today.date)}
            className="min-h-11 rounded-hud border border-hud-line px-4 py-2 text-left aria-pressed:border-hud-amber"
          >
            <b>{summaryLine(today)}</b>
            <span className="ml-2 text-sm text-hud-muted">{today.theme}</span>
          </button>
        ) : (
          <p className="text-sm">
            {list.isRestDay ? "今日はお休み" : THINKING_MESSAGES["MSG-072"]}
          </p>
        )}
      </section>

      {carryovers.length > 0 && (
        <section aria-label="持ち越し" className="flex flex-col gap-2">
          <h2 className="text-sm text-hud-muted">持ち越し</h2>
          {carryovers.map((item) => (
            <button
              key={item.date}
              type="button"
              aria-pressed={selected === item.date}
              onClick={() => setSelected(item.date)}
              className="min-h-11 rounded-hud border border-hud-line px-4 py-2 text-left text-sm aria-pressed:border-hud-amber"
            >
              {dateLabel(item.date)} {summaryLine(item)}（続きから）
            </button>
          ))}
        </section>
      )}

      {detail !== null && (
        <article
          aria-label={`${detail.date} の思考トレ`}
          className="flex flex-col gap-4 rounded-hud border border-hud-line bg-hud-panel px-4 py-4"
        >
          {sparring && detail.timer !== null && detail.v2 === null && (
            <SparringTimer
              date={detail.date}
              timer={detail.timer}
              receivedAt={receivedAt}
              pending={pending}
              onPause={() =>
                void apply(
                  () => postThinkingTimer(detail.date, "pause"),
                  "操作",
                )
              }
              onResume={() =>
                void apply(
                  () => postThinkingTimer(detail.date, "resume"),
                  "操作",
                )
              }
            />
          )}
          <header>
            <p className="text-xs text-hud-muted">
              {dateLabel(detail.date)}・{THINKING_KIND_LABELS[detail.kind]}・
              {detail.theme}
            </p>
            <ReceivedText markdown={detail.topicMd} />
            <details className="mt-2">
              <summary className="cursor-pointer py-3 text-sm leading-5">
                回答の型
              </summary>
              <ReceivedText markdown={detail.answerFormatMd} />
            </details>
          </header>

          <section aria-label="最初の答え" className="flex flex-col gap-2">
            <h3 className="font-bold">① 最初の答え</h3>
            {detail.v1 === null ? (
              <AnswerForm
                label="最初の答え"
                disabled={pending}
                onConfirm={(text, confidence) =>
                  setConfirm({ step: "v1", text, confidence })
                }
                onTyping={onTyping}
              />
            ) : (
              <LockedAnswer label="最初の答え" step={detail.v1} />
            )}
          </section>

          {sparring && detail.v1 !== null && (
            <>
              {detail.evidenceMd !== null && (
                <section aria-label="証拠パック">
                  <details>
                    <summary className="cursor-pointer py-3 text-sm leading-5">
                      証拠パック
                    </summary>
                    <ReceivedText markdown={detail.evidenceMd} />
                  </details>
                </section>
              )}
              {detail.v2 === null && (
                <SparringLog
                  detail={detail}
                  receivedAt={receivedAt}
                  pending={pending}
                  writingV2={writingV2}
                  onTyping={onTyping}
                  onWriteV2={() => setWritingV2(true)}
                  onSend={(text) =>
                    apply(() => postThinkingTurn(detail.date, text), "送信")
                  }
                  onRetry={() =>
                    void apply(
                      () => retryThinkingRun(detail.date, "sparring"),
                      "送り直す",
                    )
                  }
                />
              )}
              {detail.v2 !== null && talk.length > 0 && (
                <details>
                  <summary className="cursor-pointer py-3 text-sm leading-5">
                    壁打ちの記録（{talk.length}件）
                  </summary>
                  <ol className="flex flex-col gap-2">
                    {talk.map((turn) => (
                      <li key={turn.seq} className="text-sm">
                        <span className="text-hud-muted">
                          {turn.speaker === "ai" ? "AI" : "あなた"}:{" "}
                        </span>
                        <span className="whitespace-pre-wrap">{turn.text}</span>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </>
          )}

          {sparring &&
            (writingV2 || detail.v2 !== null) &&
            detail.v1 !== null && (
              <section aria-label="直した答え" className="flex flex-col gap-2">
                <h3 className="font-bold">② 直した答え</h3>
                {detail.v2 === null ? (
                  <AnswerForm
                    label="直した答え"
                    disabled={pending}
                    onConfirm={(text, confidence) =>
                      setConfirm({ step: "v2", text, confidence })
                    }
                    onTyping={onTyping}
                  />
                ) : (
                  <LockedAnswer label="直した答え" step={detail.v2} />
                )}
              </section>
            )}

          {sparring && detail.v2 !== null && (
            <SummarySection
              detail={detail}
              pending={pending}
              onRetry={() =>
                void apply(
                  () => retryThinkingRun(detail.date, "sparring"),
                  "送り直す",
                )
              }
            />
          )}

          {sparring && detail.v2 !== null && (
            <section aria-label="弱点1行" className="flex flex-col gap-2">
              <h3 className="font-bold">③ 弱点1行</h3>
              {detail.weakness === null ? (
                <>
                  {detail.weaknessAi.doneAt === null &&
                    (detail.weaknessAi.state === "failed" ? (
                      <div className="flex flex-col gap-2">
                        <p role="alert" className="text-sm text-hud-warn">
                          {aiFailedText("弱点1行の案")}
                        </p>
                        <button
                          type="button"
                          className={buttonClass}
                          disabled={pending}
                          onClick={() =>
                            void apply(
                              () => retryThinkingRun(detail.date, "weakness"),
                              "送り直す",
                            )
                          }
                        >
                          送り直す
                        </button>
                      </div>
                    ) : (
                      <p role="status" className="text-sm text-hud-muted">
                        壁打ちの記録から案を作っています
                      </p>
                    ))}
                  <input
                    aria-label="弱点1行"
                    value={weaknessValue}
                    maxLength={THINKING_WEAKNESS_MAX_CHARS}
                    onChange={(event) =>
                      setWeakness(event.target.value.replace(/[\r\n]/g, ""))
                    }
                    className="min-h-11 w-full rounded border border-hud-line bg-hud-field px-3"
                  />
                  <button
                    type="button"
                    className={buttonClass}
                    disabled={pending || weaknessValue.trim() === ""}
                    onClick={() =>
                      void apply(
                        () => putThinkingWeakness(detail.date, weaknessValue),
                        "確定",
                      )
                    }
                  >
                    確定
                  </button>
                </>
              ) : (
                <p role="status">
                  <b>{detail.weakness}</b>
                  <span className="ml-2 text-sm text-hud-muted">
                    完了（考えた時間 {timeMinutes(detail.timer?.countedSeconds)}
                    分・壁打ち {timeMinutes(detail.timer?.sparringSeconds)}分）
                  </span>
                </p>
              )}
            </section>
          )}

          {!sparring && detail.v1 !== null && (
            <>
              {detail.evidenceMd !== null && (
                <section aria-label="証拠パック">
                  <details>
                    <summary className="cursor-pointer py-3 text-sm leading-5">
                      証拠パック
                    </summary>
                    <ReceivedText markdown={detail.evidenceMd} />
                  </details>
                </section>
              )}
              <AiStep
                title="反論"
                ai={detail.adversary}
                failedMessage={aiFailedText("反論")}
                pending={pending}
                onRetry={() =>
                  void apply(
                    () => retryThinkingRun(detail.date, "adversary"),
                    "送り直す",
                  )
                }
              />
            </>
          )}

          {!sparring && detail.adversary.doneAt !== null && (
            <section aria-label="直した答え" className="flex flex-col gap-2">
              <h3 className="font-bold">② 直した答え</h3>
              {detail.v2 === null ? (
                <AnswerForm
                  label="直した答え"
                  disabled={pending}
                  onConfirm={(text, confidence) =>
                    setConfirm({ step: "v2", text, confidence })
                  }
                />
              ) : (
                <LockedAnswer label="直した答え" step={detail.v2} />
              )}
            </section>
          )}

          {!sparring && detail.v2 !== null && (
            <AiStep
              title="評価"
              ai={detail.evaluation}
              failedMessage={aiFailedText("評価")}
              pending={pending}
              onRetry={() =>
                void apply(
                  () => retryThinkingRun(detail.date, "judge"),
                  "送り直す",
                )
              }
            />
          )}

          {!sparring && detail.evaluation.doneAt !== null && (
            <section aria-label="弱点1行" className="flex flex-col gap-2">
              <h3 className="font-bold">③ 弱点1行</h3>
              {detail.weakness === null ? (
                <>
                  <input
                    aria-label="弱点1行"
                    value={weaknessValue}
                    maxLength={THINKING_WEAKNESS_MAX_CHARS}
                    onChange={(event) =>
                      setWeakness(event.target.value.replace(/[\r\n]/g, ""))
                    }
                    className="min-h-11 w-full rounded border border-hud-line bg-hud-field px-3"
                  />
                  <button
                    type="button"
                    className={buttonClass}
                    disabled={pending || weaknessValue.trim() === ""}
                    onClick={() =>
                      void apply(
                        () => putThinkingWeakness(detail.date, weaknessValue),
                        "確定",
                      )
                    }
                  >
                    確定
                  </button>
                </>
              ) : (
                <p role="status">
                  <b>{detail.weakness}</b>
                  <span className="ml-2 text-sm text-hud-muted">
                    完了（所要時間 {detail.durationMinutes ?? 0}分）
                  </span>
                </p>
              )}
            </section>
          )}
        </article>
      )}

      {detail !== null && detail.previousScoreMd !== null && (
        <section aria-label="前の日の採点">
          <details>
            <summary className="cursor-pointer py-3 text-sm leading-5 text-hud-muted">
              前の日の採点
            </summary>
            <ReceivedText markdown={detail.previousScoreMd} />
          </details>
        </section>
      )}

      {past.length > 0 && (
        <section aria-label="過去の記録" className="flex flex-col gap-1">
          <h2 className="text-sm text-hud-muted">過去の記録</h2>
          <ol className="flex flex-col">
            {past.map((item) => (
              <li key={item.date}>
                <button
                  type="button"
                  onClick={() => setSelected(item.date)}
                  className="flex min-h-11 w-full items-center gap-3 border-b border-hud-line py-2 text-left text-sm"
                >
                  <span className="shrink-0 text-hud-muted">
                    {dateLabel(item.date)}
                  </span>
                  <span className="shrink-0">
                    {THINKING_KIND_LABELS[item.kind]}
                  </span>
                  <span className="min-w-0 truncate">{item.weakness}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}

      <Link
        href="/essence"
        className="flex min-h-11 items-center text-sm text-hud-muted underline"
      >
        これまでの Essence の記録
      </Link>

      <ConfirmPanel
        open={confirm !== null}
        message={THINKING_MESSAGES["MSG-073"]}
        confirmLabel="確定する"
        cancelLabel="やめる"
        onConfirm={() => {
          const current = confirm;
          setConfirm(null);
          if (current === null || detail === null) return;
          void apply(
            () =>
              putThinkingAnswer(
                detail.date,
                current.step,
                current.text,
                current.confidence,
              ),
            "確定",
          );
        }}
        onCancel={() => setConfirm(null)}
      />
      <BottomNotices notices={notices} onClose={() => setNotices([])} />
    </div>
  );
}
