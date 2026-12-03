"use client";

import { useRef, useState } from "react";
import {
  essenceImagePath,
  fetchEssenceSet,
  putEssenceAnswer,
} from "../../client/essence";
import {
  ESSENCE_ANSWER_MAX_LENGTH,
  type EssenceAnswer,
  type EssenceSetDetail,
  splitLessonAtDivider,
} from "../../contracts/essence";
import { type BottomNotice, BottomNotices } from "../../ui/bottom-notices";
import { ConfirmPanel } from "../../ui/confirm-panel";
import { EssenceLesson } from "../../ui/kinds/essence/lesson";
import { ReceivedText } from "../../ui/received-text";
import {
  STUDY_BUTTON_CLASS as buttonClass,
  type Stage,
  StageMarks,
} from "../english/study-parts";
import { ESSENCE_MESSAGES } from "./messages";

// SCR-013 本質の学習の部品（DD-01 M35。BD-03 SCR-013、BD-02 FN-032、FN-033。CR-026）。
// 段は教材 → 問題 → 採点の順。段の印（O02）を押すと、その段へ移る（CR-041）。採点の段の印は、
// 完了したことのある教材だけ押せる（完了の前は答えの例と採点が無いため）。
// - 教材の段: 今日の問いの後に4コマの画像を置き、レッスンを出す（O03、O04）。「問題へ」（A03）。
// - 問題の段: 問題を1問ずつ出し、答えを画面の中に預かる（A04）。本人は ○△× を付けない（RD-03 R27）。
//   「完了」（A07）で答えを残し、採点の段へ進む。未回答があっても押せる。
//   問題の段の下の「教材へ戻る」は置かない（CR-041。段の印で戻れるため）。
// - 採点の段（完了したことのある教材だけ）: 問題ごとにあなたの答え（O05）、答えの例と観点（O06）、
//   sharpen が返した採点（O07。○△× と返しの文）か「採点待ち」を出し、締めの一言（O08）を終わりに置く。
// 完了の前は、サーバが答えの例と観点（`answerMd`）を返さない（DD-02 FN-032）。完了で残せたら教材を
// 読み直し、答えの例と観点と返った採点を出す。
// 完了したことのある教材は、教材の段に前の答えと採点の段への入口を出し、「やり直す」（A11）で前の答えを
// 初めの値にして問題の段の1問目から始め直す。置き換えは MSG-006 で確かめる（RD-03 R29）。
// 残せなければ MSG-007、送り直しても通らない誤り（400、403）は MSG-019 を下の知らせに出す。
// 「保存」（A08）と「未読に戻す」（A12）は置かない（CR-041。本人「Library に保存は要らない」）。
// sharpen の採点の ○△× はアンバーで出し、ボタンと入力の枠もアンバーにする（CR-041）。
// 先に答える問題（`phase: "before"`。CR-042）があり、教材に区切りの行があるセット:
// - 教材の段は、区切りより前（題材）の下に先に答える問題を答えの欄つきで出す。区切りの行から下は、
//   先に答える問題の答えがすべて空でなくなって「答えて続きを読む」（A15）を押すまで出さない。
//   押す前は「問題へ」と段の印の問題の段を押せない（先に読めないようにするため）。
// - 押したあとは、先に答える問題の答えを読むだけの形で残す（書き換えさせない）。
// - 問題の段には、先に答える問題を出さない。答えは画面の中に預かり、「完了」で全部の問題の答えを一度に送る。
// - 完了したことのある教材と「やり直す」は、区切りの行から下をはじめから出す。
// 先に答える問題が無いセット（CR-042 より前の形）は、今までどおりの画面で出す。

const GRADE_LABELS = { o: "○", d: "△", x: "×" } as const;

const answerFieldClass =
  "my-3 w-full rounded border border-hud-amber/70 bg-transparent px-3 py-2 text-base";

function initialAnswers(
  lastAnswer: EssenceAnswer | null,
): Record<number, string> {
  const answers: Record<number, string> = {};
  for (const item of lastAnswer?.answers ?? []) answers[item.no] = item.answer;
  return answers;
}

type MessageId = keyof typeof ESSENCE_MESSAGES;

export function EssenceStudy({ set: initialSet }: { set: EssenceSetDetail }) {
  const [set, setSet] = useState<EssenceSetDetail>(initialSet);
  const [stage, setStage] = useState<Stage>("material");
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>(() =>
    initialAnswers(initialSet.lastAnswer),
  );
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [notices, setNotices] = useState<BottomNotice[]>([]);
  // 完了したことのある教材は、区切りの行から下をはじめから出す（CR-042）。
  const [revealed, setRevealed] = useState(initialSet.lastAnswer !== null);
  const problems = set.problems;
  const lastAnswer = set.lastAnswer;
  const beforeProblems = problems.filter((item) => item.phase === "before");
  // 先に答える問題があり、区切りの行があるときだけ、教材の中で答える形にする（CR-042）。
  const divided =
    beforeProblems.length > 0 ? splitLessonAtDivider(set.lessonMd) : null;
  const stageProblems =
    divided === null
      ? problems
      : problems.filter((item) => item.phase !== "before");
  const locked = divided !== null && !revealed;
  const answerOf = (no: number) => answers[no] ?? "";
  const setAnswer = (no: number, value: string) => {
    if ([...value].length > ESSENCE_ANSWER_MAX_LENGTH) return;
    setAnswers((previous) => ({ ...previous, [no]: value }));
  };
  const beforeAnswered = beforeProblems.every(
    (item) => answerOf(item.no).trim() !== "",
  );
  const gradeOf = (no: number) =>
    set.grading?.grades.find((grade) => grade.no === no) ?? null;

  const showNotice = (id: MessageId) => {
    setNotices((previous) => [
      ...previous.filter((notice) => notice.id !== id),
      { id, kind: "error", text: ESSENCE_MESSAGES[id] },
    ]);
  };

  const restart = () => {
    setAnswers(initialAnswers(lastAnswer));
    setIndex(0);
    setStage("questions");
  };

  const send = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const result = await putEssenceAnswer(set.contentId, {
        answers: problems.map((item) => ({
          no: item.no,
          answer: answerOf(item.no),
        })),
      });
      if (result.status === "ok") {
        setNotices([]);
        // 答えの例と観点と返った採点を出すため、教材を読み直す。読めなければ残した答えだけを替える。
        const reloaded = await fetchEssenceSet(set.contentId).catch(() => null);
        setSet((previous) =>
          reloaded !== null && reloaded.status === "ok"
            ? reloaded.value
            : {
                ...previous,
                lastAnswer: result.value,
                state: { ...previous.state, isRead: true },
              },
        );
        setStage("grading");
      } else if (result.status === "rejected") {
        showNotice("MSG-019");
      } else if (result.status === "failed") {
        showNotice("MSG-007");
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const complete = () => {
    if (submittingRef.current) return;
    if (lastAnswer !== null) {
      setConfirming(true);
      return;
    }
    void send();
  };

  const problem = stageProblems[index];

  // 右下に固定した「AI に質問」（CR-041）が終わりのボタンに重ならないよう、下を空ける。
  return (
    <div className="px-4 pb-28">
      <h2 className="my-2 text-lg font-bold">{set.unitTitle}</h2>
      <StageMarks
        stage={stage}
        onSelect={setStage}
        disabled={[
          ...(locked ? (["questions"] as const) : []),
          ...(lastAnswer === null ? (["grading"] as const) : []),
        ]}
      />

      {stage === "material" && (
        <section aria-label="教材の段">
          <EssenceLesson
            lessonMd={divided === null ? set.lessonMd : divided.head}
            imageSrc={set.hasImage ? essenceImagePath(set.contentId) : null}
          />
          {divided !== null && (
            <section aria-label="先に考える問題" className="mt-4">
              {beforeProblems.map((item) => (
                <div key={item.no} className="mb-4">
                  <ReceivedText markdown={item.questionMd} />
                  {revealed ? (
                    <div
                      aria-label={`問題 ${item.no} のあなたの答え`}
                      className="my-3 rounded border border-hud-line px-3 py-2"
                    >
                      <p className="text-xs text-hud-muted">あなたの答え</p>
                      <p className="whitespace-pre-wrap">
                        {answerOf(item.no) === ""
                          ? "未回答"
                          : answerOf(item.no)}
                      </p>
                    </div>
                  ) : (
                    <textarea
                      aria-label={`問題 ${item.no} の答え`}
                      value={answerOf(item.no)}
                      rows={4}
                      onChange={(event) =>
                        setAnswer(item.no, event.target.value)
                      }
                      className={answerFieldClass}
                    />
                  )}
                </div>
              ))}
              {!revealed && (
                <button
                  type="button"
                  className={buttonClass}
                  disabled={!beforeAnswered}
                  onClick={() => setRevealed(true)}
                >
                  答えて続きを読む
                </button>
              )}
            </section>
          )}
          {divided !== null && revealed && (
            <section aria-label="続き" className="mt-6">
              <ReceivedText markdown={divided.rest} />
            </section>
          )}
          {lastAnswer !== null && (
            <section aria-label="前の答え" className="mt-6">
              <h3 className="font-bold">前の答え</h3>
              <ol>
                {lastAnswer.answers.map((item) => {
                  const grade = gradeOf(item.no);
                  return (
                    <li
                      key={item.no}
                      className="border-b border-hud-line py-2 text-sm"
                    >
                      問題 {item.no}
                      {grade !== null && (
                        <>
                          :{" "}
                          <span className="font-bold text-hud-amber">
                            {GRADE_LABELS[grade.grade]}
                          </span>
                        </>
                      )}
                      （あなたの答え:{" "}
                      {item.answer === "" ? "未回答" : item.answer}）
                    </li>
                  );
                })}
              </ol>
            </section>
          )}
          <div className="mt-6 flex flex-wrap gap-2">
            {!locked && (
              <button
                type="button"
                className={buttonClass}
                onClick={() => setStage("questions")}
              >
                問題へ
              </button>
            )}
            {lastAnswer !== null && (
              <>
                <button
                  type="button"
                  className={buttonClass}
                  onClick={() => setStage("grading")}
                >
                  採点を見る
                </button>
                <button type="button" className={buttonClass} onClick={restart}>
                  やり直す
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {stage === "questions" && (
        <section aria-label="問題の段">
          {problem !== undefined && (
            <>
              <p className="text-sm">
                {divided === null ? "問題" : "残りの問題"} {index + 1} /{" "}
                {stageProblems.length}
              </p>
              <ReceivedText markdown={problem.questionMd} />
              <textarea
                aria-label={`問題 ${problem.no} の答え`}
                value={answerOf(problem.no)}
                rows={4}
                onChange={(event) => setAnswer(problem.no, event.target.value)}
                className={answerFieldClass}
              />
              {stageProblems.length > 1 && (
                <div className="my-3 flex gap-2">
                  <button
                    type="button"
                    className={buttonClass}
                    disabled={index === 0}
                    onClick={() => setIndex(index - 1)}
                  >
                    前の問題
                  </button>
                  <button
                    type="button"
                    className={buttonClass}
                    disabled={index >= stageProblems.length - 1}
                    onClick={() => setIndex(index + 1)}
                  >
                    次の問題
                  </button>
                </div>
              )}
            </>
          )}
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              className={buttonClass}
              disabled={submitting}
              aria-busy={submitting}
              onClick={complete}
            >
              完了
            </button>
          </div>
        </section>
      )}

      {stage === "grading" && (
        <section aria-label="採点の段">
          {set.grading === null && (
            <p
              role="status"
              className="my-3 rounded border border-hud-line px-3 py-2 text-sm"
            >
              採点待ち（sharpen が採点すると、ここに出ます）
            </p>
          )}
          <ol>
            {problems.map((item) => {
              const grade = gradeOf(item.no);
              const answer =
                lastAnswer?.answers.find((a) => a.no === item.no)?.answer ?? "";
              return (
                <li key={item.no} className="border-b border-hud-line py-3">
                  <h3 className="font-bold">問題 {item.no}</h3>
                  <ReceivedText markdown={item.questionMd} />
                  <p className="my-2 text-sm">
                    あなたの答え: {answer === "" ? "（未回答）" : answer}
                  </p>
                  {grade !== null && (
                    <section aria-label={`問題 ${item.no} の採点`}>
                      <p className="text-lg font-bold text-hud-amber">
                        {GRADE_LABELS[grade.grade]}
                      </p>
                      {grade.feedbackMd !== "" && (
                        <ReceivedText markdown={grade.feedbackMd} />
                      )}
                    </section>
                  )}
                  {item.answerMd !== null && (
                    <details className="mt-2">
                      <summary className="min-h-11 cursor-pointer py-2">
                        答えの例と観点
                      </summary>
                      <ReceivedText markdown={item.answerMd} />
                    </details>
                  )}
                </li>
              );
            })}
          </ol>
          {set.closingMd !== null && set.closingMd !== "" && (
            <section aria-label="締めの一言" className="mt-4">
              <ReceivedText markdown={set.closingMd} />
            </section>
          )}
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              className={buttonClass}
              onClick={() => setStage("material")}
            >
              教材へ戻る
            </button>
          </div>
        </section>
      )}
      <ConfirmPanel
        open={confirming}
        message={ESSENCE_MESSAGES["MSG-006"]}
        confirmLabel="置き換える"
        cancelLabel="やめる"
        onConfirm={() => {
          setConfirming(false);
          void send();
        }}
        onCancel={() => setConfirming(false)}
      />
      <BottomNotices
        notices={notices}
        onClose={(id) =>
          setNotices((previous) =>
            previous.filter((notice) => notice.id !== id),
          )
        }
      />
    </div>
  );
}
