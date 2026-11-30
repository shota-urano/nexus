"use client";

import { useRef, useState } from "react";
import { setRead, setSaved } from "../../client/news";
import type { ContentState } from "../../contracts/news";
import { ENGLISH_MESSAGES } from "./messages";

// 学習の画面の「保存」「保存を外す」と「未読に戻す」（BD-03 SCR-005-A08・A12、SCR-013-A08・A12。CR-035）。
// 英語の学習（M04）と Essence の学習（M35）で使う。
// - 「保存」「保存を外す」はいつでも出し、保存の状態で言葉を入れ替える（FN-006、BD-09 4章）。
// - 「未読に戻す」は既読のときだけ出す。教材は完了で既読になるので、「読んだ」は出さない（FN-005、BD-09 4章）。
// - 押してから結果が出るまで、そのボタンを押せなくする（BD-03 の二重実行の防止）。
// - 失敗したら MSG-003（操作の名前を入れる）を呼んだ画面に渡す。401（MSG-020）は M01 の枠が出すので渡さない。

type Operation = "保存" | "保存を外す" | "未読に戻す";

export function stateFailedText(operation: Operation): string {
  return ENGLISH_MESSAGES["MSG-003"].replace("{操作}", () => operation);
}

type Action = "read" | "saved";

const buttonClass = "min-h-11 rounded border px-4 disabled:opacity-50";

export function StudyStateButtons({
  contentId,
  isRead,
  isSaved,
  onChange,
  onFailed,
}: {
  contentId: number;
  isRead: boolean;
  isSaved: boolean;
  /** 変えた後の状態（サーバが返した値） */
  onChange: (state: Pick<ContentState, "isRead" | "isSaved">) => void;
  /** 失敗したときの知らせの文（MSG-003）。成功したら null */
  onFailed: (action: Action, text: string | null) => void;
}) {
  const [pending, setPending] = useState<Record<Action, boolean>>({
    read: false,
    saved: false,
  });
  // 続けて押されたとき、画面を描き直す前の2回目も止める。
  const pendingRef = useRef<Record<Action, boolean>>({
    read: false,
    saved: false,
  });

  async function change(
    action: Action,
    operation: Operation,
    call: () => ReturnType<typeof setRead>,
  ) {
    if (pendingRef.current[action]) return;
    pendingRef.current[action] = true;
    setPending((previous) => ({ ...previous, [action]: true }));
    let result: Awaited<ReturnType<typeof setRead>>;
    try {
      result = await call();
    } catch {
      result = { status: "failed" };
    }
    pendingRef.current[action] = false;
    setPending((previous) => ({ ...previous, [action]: false }));
    if (result.status === "ok") {
      onChange({ isRead: result.value.isRead, isSaved: result.value.isSaved });
      onFailed(action, null);
    } else if (result.status !== "unauthorized") {
      onFailed(action, stateFailedText(operation));
    }
  }

  const saveLabel = isSaved ? "保存を外す" : "保存";

  return (
    <div
      role="group"
      aria-label="教材の保存と既読"
      className="mt-8 flex flex-wrap gap-2 border-t pt-4"
    >
      <button
        type="button"
        className={buttonClass}
        disabled={pending.saved}
        aria-busy={pending.saved}
        onClick={() =>
          void change("saved", saveLabel, () => setSaved(contentId, !isSaved))
        }
      >
        {saveLabel}
      </button>
      {isRead && (
        <button
          type="button"
          className={buttonClass}
          disabled={pending.read}
          aria-busy={pending.read}
          onClick={() =>
            void change("read", "未読に戻す", () => setRead(contentId, false))
          }
        >
          未読に戻す
        </button>
      )}
    </div>
  );
}
