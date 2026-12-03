"use client";

import { useRef, useState } from "react";
import { setSaved } from "../../client/news";
import type { ContentState } from "../../contracts/news";
import { ENGLISH_MESSAGES } from "./messages";

// 学習の画面の「Library に保存」「Library から外す」（BD-03 SCR-005-A08、SCR-013-A08。CR-035、CR-041）。
// 英語の学習（M04）と Essence の学習（M35）で使う。
// - いつでも出し、保存の状態で言葉を入れ替える（FN-006、BD-09 4章）。保存すると Library（保存した内容の一覧。
//   SCR-009）に並ぶことが分かるように、ボタンの言葉に Library を入れ、横に短い説明を出す（CR-041）。
// - 「未読に戻す」（A12）は置かない（CR-041）。教材は完了で既読になり、未読に戻す使い道が無いため。
// - 押してから結果が出るまで、ボタンを押せなくする（BD-03 の二重実行の防止）。
// - 失敗したら MSG-003（操作の名前「保存」「保存を外す」を入れる）を呼んだ画面に渡す。
//   401（MSG-020）は M01 の枠が出すので渡さない。

type Operation = "保存" | "保存を外す";

export function stateFailedText(operation: Operation): string {
  return ENGLISH_MESSAGES["MSG-003"].replace("{操作}", () => operation);
}

export const SAVE_LABEL = "Library に保存";
export const UNSAVE_LABEL = "Library から外す";
export const SAVE_HINT =
  "保存すると、ホームの Library（保存した内容）から開けます。";

type Action = "saved";

const buttonClass = "min-h-11 rounded border px-4 disabled:opacity-50";

export function StudyStateButtons({
  contentId,
  isSaved,
  onChange,
  onFailed,
}: {
  contentId: number;
  isSaved: boolean;
  /** 変えた後の状態（サーバが返した値） */
  onChange: (state: Pick<ContentState, "isSaved">) => void;
  /** 失敗したときの知らせの文（MSG-003）。成功したら null */
  onFailed: (action: Action, text: string | null) => void;
}) {
  const [pending, setPending] = useState(false);
  // 続けて押されたとき、画面を描き直す前の2回目も止める。
  const pendingRef = useRef(false);

  async function change() {
    if (pendingRef.current) return;
    const operation: Operation = isSaved ? "保存を外す" : "保存";
    pendingRef.current = true;
    setPending(true);
    let result: Awaited<ReturnType<typeof setSaved>>;
    try {
      result = await setSaved(contentId, !isSaved);
    } catch {
      result = { status: "failed" };
    }
    pendingRef.current = false;
    setPending(false);
    if (result.status === "ok") {
      onChange({ isSaved: result.value.isSaved });
      onFailed("saved", null);
    } else if (result.status !== "unauthorized") {
      onFailed("saved", stateFailedText(operation));
    }
  }

  return (
    <div
      role="group"
      aria-label="教材の保存"
      className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-4"
    >
      <button
        type="button"
        className={buttonClass}
        disabled={pending}
        aria-busy={pending}
        onClick={() => void change()}
      >
        {isSaved ? UNSAVE_LABEL : SAVE_LABEL}
      </button>
      <p className="text-sm text-hud-muted">{SAVE_HINT}</p>
    </div>
  );
}
