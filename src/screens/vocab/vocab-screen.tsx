"use client";

import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  addVocabWord,
  answerVocab,
  deleteVocabWord,
  editVocabWord,
  fetchVocabState,
  fetchVocabWords,
  markVocabLearned,
} from "../../client/vocab";
import type {
  VocabGrade,
  VocabLearnItem,
  VocabReviewItem,
  VocabStateView,
  VocabWord,
  VocabWordInput,
} from "../../contracts/vocab";
import { ConfirmPanel } from "../../ui/confirm-panel";
import { EmptyState } from "../../ui/empty-state";
import { gradeAnswer } from "./grading";
import { fill, VOCAB_MESSAGES } from "./messages";
import { loadVoice, speak } from "./speech";

// SCR-018 単語帳（DD-01 M42。BD-03 SCR-018、BD-02 FN-051〜FN-054。CR-034）。
// sharpen の単語帳（`apps/vocab/`）の画面を NEXUS の中に移したもの（V7 の答え: 機能は全部そのまま）。
// - 覚える（O01）: 未学習の語を「語・意味・例」で並べ、「発音」と「learned」（A02）。「語を足す」（A07）。
// - 復習（O02〜O05）: 期日の語を1語ずつ、訳を見て英語を書いて答える（A03）。例の句の語は伏せる。
//   ○・△・× を出し、本人がその場で直せる。「あとで」（A04）は今日の残りの最後に回すだけ。
//   × の語はその日の最後にもう一度出し、正解するまで繰り返す（記録は残すが、予定は最初の答えだけで動く）。
// - 全部の語（O06）: 語を探し、直す（A08）・消す（A09。確かめてから）。V2 の答え。
// - 開いていたタブは端末に覚える（localStorage。読めなくても動く）。
// - 409 は MSG-063（ほかの端末で答え済み）か MSG-062（同じ語）を出し、読み直す。

type Tab = "learn" | "review" | "all";
const TAB_KEY = "vocab-tab";
const GRADE_LABELS: Record<VocabGrade, string> = {
  o: "○ 正解",
  d: "△ 綴りが近い",
  x: "× ちがう",
};
const GRADE_MARKS: Record<VocabGrade, string> = { o: "○", d: "△", x: "×" };
const STATE_LABELS = { unlearned: "未学習", learning: "学習中" } as const;

const buttonClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-hud border border-hud-line px-3 text-sm disabled:opacity-50";
const mainButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-hud border border-hud-amber bg-hud-amber/20 px-4 text-sm font-bold disabled:opacity-50";
const fieldClass =
  "min-h-11 w-full rounded-lg border border-hud-line bg-hud-field px-3 text-base text-hud-text";

function savedTab(): Tab | null {
  try {
    const value = localStorage.getItem(TAB_KEY);
    return value === "learn" || value === "review" || value === "all"
      ? value
      : null;
  } catch {
    return null;
  }
}

function saveTab(tab: Tab): void {
  try {
    localStorage.setItem(TAB_KEY, tab);
  } catch {
    // 覚えられなくても動く。
  }
}

type Phase = "loading" | "ready" | "failed" | "unauthorized";

export function VocabScreen() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [state, setState] = useState<VocabStateView | null>(null);
  // 復習の並び（やり直しと「あとで」で並べ替える）と、今の位置。
  const [queue, setQueue] = useState<VocabReviewItem[]>([]);
  const [index, setIndex] = useState(0);
  const [tab, setTab] = useState<Tab>("learn");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    const result = await fetchVocabState(signal);
    if (signal?.aborted) return;
    if (result.status === "ok") {
      setState(result.value);
      setQueue(result.value.due);
      setIndex(0);
      setPhase("ready");
      setTab(
        (current) =>
          savedTab() ??
          (current === "learn" && result.value.learn.length === 0
            ? "review"
            : current),
      );
    } else if (result.status === "unauthorized") {
      setPhase("unauthorized");
    } else {
      setPhase("failed");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const run = async () => {
      await load(controller.signal);
    };
    run().catch(() => undefined);
    void loadVoice();
    return () => controller.abort();
  }, [load]);

  const choose = (next: Tab) => {
    setTab(next);
    saveTab(next);
  };

  if (phase === "unauthorized") return null;
  if (phase === "loading") {
    return (
      <p role="status" className="px-4 py-6 text-center text-sm text-hud-muted">
        読み込み中
      </p>
    );
  }
  if (phase === "failed" || state === null) {
    return <EmptyState message={VOCAB_MESSAGES["MSG-019"]} />;
  }

  const remaining = Math.max(queue.length - index, 0);
  const onConflict = (message: string) => {
    setError(message);
    void load();
  };

  return (
    <div className="mx-auto flex max-w-[640px] flex-col gap-3 px-4 pb-10">
      <div role="tablist" aria-label="単語帳" className="flex gap-2">
        {(
          [
            ["learn", `覚える ${state.learn.length}`],
            ["review", `復習 ${remaining}`],
            ["all", "全部の語"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => choose(key)}
            className={`min-h-11 flex-1 rounded-hud border px-2 text-sm ${
              tab === key
                ? "border-hud-amber font-bold text-hud-amber"
                : "border-hud-line"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {error !== null && (
        <p role="alert" className="text-sm text-hud-warn">
          {error}
        </p>
      )}
      {tab === "learn" && (
        <LearnTab
          items={state.learn}
          onLearned={(wordId) =>
            setState({
              ...state,
              learn: state.learn.filter((item) => item.wordId !== wordId),
            })
          }
          onAdded={() => void load()}
          onError={setError}
          onConflict={onConflict}
        />
      )}
      {tab === "review" && (
        <ReviewTab
          queue={queue}
          index={index}
          onNext={(next) => {
            setQueue(next);
            setIndex((current) => current + 1);
          }}
          onLater={() => {
            const next = [...queue];
            const [item] = next.splice(index, 1);
            next.push(item);
            setQueue(next);
          }}
          onError={setError}
          onConflict={onConflict}
        />
      )}
      {tab === "all" && <AllTab onChanged={() => void load()} />}
    </div>
  );
}

function LearnTab({
  items,
  onLearned,
  onAdded,
  onError,
  onConflict,
}: {
  items: VocabLearnItem[];
  onLearned: (wordId: number) => void;
  onAdded: () => void;
  onError: (message: string | null) => void;
  onConflict: (message: string) => void;
}) {
  const [pending, setPending] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);

  async function learned(item: VocabLearnItem) {
    setPending(item.wordId);
    onError(null);
    const result = await markVocabLearned(item.wordId);
    setPending(null);
    if (result.status === "ok") onLearned(item.wordId);
    else if (result.status === "conflict") {
      onConflict(VOCAB_MESSAGES["MSG-063"]);
    } else if (result.status !== "unauthorized") {
      onError(fill(VOCAB_MESSAGES["MSG-003"], { 操作: "記録" }));
    }
  }

  return (
    <section aria-label="覚える" className="flex flex-col gap-2">
      {adding ? (
        <WordForm
          title="語を足す"
          initial={{ word: "", meaning: "", example: "" }}
          submitLabel="足す"
          onCancel={() => setAdding(false)}
          onSubmit={async (input) => {
            const result = await addVocabWord(input);
            if (result.status === "ok") {
              setAdding(false);
              onAdded();
              return null;
            }
            if (result.status === "duplicate") {
              return fill(VOCAB_MESSAGES["MSG-062"], { 語: input.word.trim() });
            }
            return fill(VOCAB_MESSAGES["MSG-003"], { 操作: "足す" });
          }}
        />
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className={`${buttonClass} self-end`}
        >
          語を足す
        </button>
      )}
      {items.length === 0 ? (
        <EmptyState message={VOCAB_MESSAGES["MSG-064"]} />
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li
              key={item.wordId}
              data-testid="learn-item"
              className="flex items-center gap-3 rounded-hud border border-hud-line bg-hud-panel px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="text-lg font-bold">{item.word}</p>
                <p>{item.meaning}</p>
                <p className="text-sm text-hud-muted">{item.example}</p>
              </div>
              <div className="flex shrink-0 flex-col gap-2">
                <button
                  type="button"
                  aria-label={`${item.word} の発音`}
                  onClick={() => void speak(item.word)}
                  className={buttonClass}
                >
                  発音
                </button>
                <button
                  type="button"
                  disabled={pending === item.wordId}
                  onClick={() => void learned(item)}
                  className={buttonClass}
                >
                  learned
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ReviewTab({
  queue,
  index,
  onNext,
  onLater,
  onError,
  onConflict,
}: {
  queue: VocabReviewItem[];
  index: number;
  onNext: (queue: VocabReviewItem[]) => void;
  onLater: () => void;
  onError: (message: string | null) => void;
  onConflict: (message: string) => void;
}) {
  const item = queue[index];
  const [given, setGiven] = useState("");
  const [grade, setGrade] = useState<VocabGrade | null>(null);
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [item, grade]);

  if (item === undefined) {
    return <EmptyState message={VOCAB_MESSAGES["MSG-065"]} />;
  }

  const check = () => {
    const result = gradeAnswer(given, item.word);
    setGrade(result);
    void speak(item.word);
  };

  async function next() {
    if (grade === null || item === undefined) return;
    setSending(true);
    onError(null);
    const result = await answerVocab(item.wordId, {
      grade,
      answer: given,
      retry: item.retry,
    });
    setSending(false);
    if (result.status === "ok") {
      // × の語はその日の最後にもう一度出す（正解するまで）。
      const nextQueue =
        grade === "x" ? [...queue, { ...item, retry: true }] : queue;
      setGiven("");
      setGrade(null);
      onNext(nextQueue);
    } else if (result.status === "conflict") {
      setGiven("");
      setGrade(null);
      onConflict(VOCAB_MESSAGES["MSG-063"]);
    } else if (result.status !== "unauthorized") {
      onError(fill(VOCAB_MESSAGES["MSG-003"], { 操作: "記録" }));
    }
  }

  return (
    <section aria-label="復習" className="flex flex-col gap-2">
      <p className="text-sm text-hud-muted">
        残り {queue.length - index} 語{item.retry ? "・もう一度" : ""}
      </p>
      <div className="rounded-hud border border-hud-line bg-hud-panel px-4 py-4">
        <p data-testid="review-prompt" className="text-xl font-bold">
          {item.meaning}
        </p>
        {item.hint !== "" && <p className="pb-3 text-hud-muted">{item.hint}</p>}
        {grade === null ? (
          <form
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              check();
            }}
            className="flex flex-col gap-3"
          >
            <input
              ref={inputRef}
              type="text"
              aria-label="英語で書く"
              placeholder="英語で書く"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              value={given}
              onChange={(event) => setGiven(event.target.value)}
              className={fieldClass}
            />
            <div className="flex gap-2">
              <button type="submit" className={`${mainButtonClass} flex-1`}>
                答える
              </button>
              {!item.retry && (
                <button
                  type="button"
                  onClick={() => {
                    setGiven("");
                    onLater();
                  }}
                  className={`${buttonClass} flex-1`}
                >
                  あとで
                </button>
              )}
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-2">
            <p
              data-testid="verdict"
              className={`text-lg font-bold ${
                grade === "o"
                  ? "text-[#6cc08b]"
                  : grade === "d"
                    ? "text-[#e0bd55]"
                    : "text-hud-warn"
              }`}
            >
              {GRADE_LABELS[grade]}
            </p>
            {given !== "" && grade !== "o" && (
              <p className="text-sm text-hud-muted">あなた: {given}</p>
            )}
            <div className="flex items-center gap-3">
              <p className="flex-1 text-lg font-bold">{item.word}</p>
              <button
                type="button"
                onClick={() => void speak(item.word)}
                className={buttonClass}
              >
                発音
              </button>
            </div>
            <p className="text-sm text-hud-muted">{item.example}</p>
            <div
              role="radiogroup"
              aria-label="判定を直す"
              className="flex gap-2"
            >
              {(["o", "d", "x"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={grade === key}
                  onClick={() => setGrade(key)}
                  className={`min-h-11 flex-1 rounded-hud border ${
                    grade === key
                      ? "border-hud-text font-bold"
                      : "border-hud-line text-hud-muted"
                  }`}
                >
                  {GRADE_MARKS[key]}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={sending}
              onClick={() => void next()}
              className={mainButtonClass}
            >
              次へ
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function AllTab({ onChanged }: { onChanged: () => void }) {
  const [words, setWords] = useState<VocabWord[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [removing, setRemoving] = useState<VocabWord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const result = await fetchVocabWords();
    if (result.status === "ok") setWords(result.value);
    else if (result.status !== "unauthorized") setFailed(true);
  }, []);

  useEffect(() => {
    let alive = true;
    fetchVocabWords().then(
      (result) => {
        if (!alive) return;
        if (result.status === "ok") setWords(result.value);
        else if (result.status !== "unauthorized") setFailed(true);
      },
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, []);

  if (failed) return <EmptyState message={VOCAB_MESSAGES["MSG-019"]} />;
  if (words === null) {
    return (
      <p role="status" className="py-6 text-center text-sm text-hud-muted">
        読み込み中
      </p>
    );
  }
  const q = query.trim().toLowerCase();
  const shown =
    q === ""
      ? words
      : words.filter(
          (word) =>
            word.word.toLowerCase().includes(q) || word.meaning.includes(q),
        );

  return (
    <section aria-label="全部の語" className="flex flex-col gap-2">
      <input
        type="search"
        aria-label="語を探す"
        placeholder="語か意味で探す"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className={fieldClass}
      />
      <p className="text-sm text-hud-muted">
        {shown.length} 語（全部で {words.length} 語）
      </p>
      {error !== null && (
        <p role="alert" className="text-sm text-hud-warn">
          {error}
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {shown.map((word) => (
          <li
            key={word.wordId}
            data-testid="word-row"
            className="rounded-hud border border-hud-line bg-hud-panel px-4 py-3"
          >
            {editing === word.wordId ? (
              <WordForm
                title="語を直す"
                initial={{
                  word: word.word,
                  meaning: word.meaning,
                  example: word.example,
                }}
                submitLabel="直す"
                onCancel={() => setEditing(null)}
                onSubmit={async (input) => {
                  const result = await editVocabWord(word.wordId, input);
                  if (result.status === "ok") {
                    setEditing(null);
                    await reload();
                    onChanged();
                    return null;
                  }
                  if (result.status === "duplicate") {
                    return fill(VOCAB_MESSAGES["MSG-062"], {
                      語: input.word.trim(),
                    });
                  }
                  return fill(VOCAB_MESSAGES["MSG-003"], { 操作: "直す" });
                }}
              />
            ) : (
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{word.word}</p>
                  <p className="text-sm">{word.meaning}</p>
                  <p className="text-xs text-hud-muted">
                    {STATE_LABELS[word.state]}
                    {word.nextDate !== null && `・次は ${word.nextDate}`}
                    {word.lastResult !== "" && `・${word.lastResult}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditing(word.wordId)}
                  className={buttonClass}
                >
                  直す
                </button>
                <button
                  type="button"
                  onClick={() => setRemoving(word)}
                  className={buttonClass}
                >
                  消す
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <ConfirmPanel
        open={removing !== null}
        message={fill(VOCAB_MESSAGES["MSG-066"], { 語: removing?.word ?? "" })}
        confirmLabel="消す"
        cancelLabel="やめる"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const target = removing;
          setRemoving(null);
          if (target === null) return;
          void deleteVocabWord(target.wordId).then(async (result) => {
            if (result.status === "ok") {
              setError(null);
              await reload();
              onChanged();
            } else if (result.status !== "unauthorized") {
              setError(fill(VOCAB_MESSAGES["MSG-003"], { 操作: "消す" }));
            }
          });
        }}
      />
    </section>
  );
}

function WordForm({
  title,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  title: string;
  initial: VocabWordInput;
  submitLabel: string;
  onSubmit: (input: VocabWordInput) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [values, setValues] = useState(initial);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clean = (text: string) => text.replace(/[\r\n|]/g, "");
  const canSend =
    !sending && values.word.trim() !== "" && values.meaning.trim() !== "";
  return (
    <form
      aria-label={title}
      onSubmit={async (event) => {
        event.preventDefault();
        if (!canSend) return;
        setSending(true);
        const message = await onSubmit(values);
        setSending(false);
        setError(message);
      }}
      className="flex flex-col gap-2 rounded-hud border border-hud-line bg-hud-panel px-4 py-3"
    >
      <p className="text-sm font-bold">{title}</p>
      {(
        [
          ["word", "語", 100],
          ["meaning", "意味", 200],
          ["example", "例（英語 → 訳）", 300],
        ] as const
      ).map(([key, label, max]) => (
        <label key={key} className="flex flex-col gap-1 text-xs">
          {label}
          <input
            type="text"
            value={values[key]}
            maxLength={max}
            onChange={(event) =>
              setValues({ ...values, [key]: clean(event.target.value) })
            }
            className={fieldClass}
          />
        </label>
      ))}
      {error !== null && (
        <p role="alert" className="text-sm text-hud-warn">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={!canSend} className={mainButtonClass}>
          {submitLabel}
        </button>
        <button type="button" onClick={onCancel} className={buttonClass}>
          やめる
        </button>
      </div>
    </form>
  );
}
