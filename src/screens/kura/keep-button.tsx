"use client";

import { AnimatePresence, motion } from "motion/react";
import {
  type FormEvent,
  useCallback,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import {
  addKuraKeepNote,
  fetchKuraKeep,
  type KuraKeepResult,
  putKuraKeep,
} from "../../client/kura-keep";
import { CAPTURE_TEXT_MAX_CHARS } from "../../contracts/capture";
import type { KuraKeep } from "../../contracts/kura-keep";
import { type BottomNotice, BottomNotices } from "../../ui/bottom-notices";
import { KuraIcon } from "../../ui/kinds/news/article-icons";
import { KURA_MESSAGES, type KuraMessageId } from "./messages";

// 記事を蔵（Kura）に入れるアイコン（SCR-003-A09、SCR-011-A09。CR-050）。置く画面は `key` を内容ID にする。
// - 押すとすぐに色を付けて送り、画面の下に小さな欄を出す。送り終わるまでは「入れています」、終わったら「入れました」と
//   出す。失敗したら色を戻して MSG-084 を出す（成功したように見せない）。
// - 欄は、何もしなければ数秒で消える。欄に入っている間、指やカーソルが乗っている間、書いた文がある間は消えない。
//   端末のキーボードを勝手に出さないよう、欄には自動で入らない。
// - 色が付いているときに押すと、入れ直さずに欄を開く（2回押しても1件）。一言を足すのも、取り消すのもこの欄でする。
//   自分で開いた欄は時間では消さず、「閉じる」か、欄の外を押すと閉じる。
// - 欄と知らせは body に出す。記事の面（BottomSheet）は動かすために transform を使うので、中に置くと画面の下に付かない。

const IDLE_MS = 6000;
const SENT_MS = 2500;

type Panel = "closed" | "new" | "again" | "sent";
type Busy = "none" | "keep" | "cancel" | "note";

export function KuraKeepButton({
  contentId,
  disabled = false,
}: {
  contentId: number;
  disabled?: boolean;
}) {
  const [isKept, setIsKept] = useState(false);
  const [notes, setNotes] = useState<KuraKeep["notes"]>([]);
  const [panel, setPanel] = useState<Panel>("closed");
  const [busy, setBusy] = useState<Busy>("none");
  const [draft, setDraft] = useState("");
  // 欄が開いていれば欄の中に、閉じていれば下の知らせに出す（重ねない）。
  const [error, setError] = useState<KuraMessageId | null>(null);
  const [held, setHeld] = useState({ focus: false, pointer: false });
  const button = useRef<HTMLButtonElement>(null);
  const panelBox = useRef<HTMLElement>(null);
  // 印を読み終わる前に押されたら、後から届いた古い印で上書きしない。
  const touched = useRef(false);
  // 送っている間に書き始めたかを、返事が来たときに確かめる。
  const written = useRef("");
  const panelId = useId();
  const keyboardInset = useKeyboardInset(panel !== "closed");

  const close = useCallback(() => {
    setPanel("closed");
    setError(null);
    setHeld({ focus: false, pointer: false });
  }, []);

  function write(text: string) {
    written.current = text;
    setDraft(text);
  }

  useEffect(() => {
    let stopped = false;
    void fetchKuraKeep(contentId).then((result) => {
      if (stopped || touched.current || result.status !== "ok") return;
      setIsKept(result.value.isKept);
      setNotes(result.value.notes);
    });
    return () => {
      stopped = true;
    };
  }, [contentId]);

  // 何もしなければ消す。
  const idle =
    (panel === "new" || panel === "sent") &&
    busy === "none" &&
    draft === "" &&
    !held.focus &&
    !held.pointer;
  useEffect(() => {
    if (!idle) return;
    const timer = setTimeout(close, panel === "sent" ? SENT_MS : IDLE_MS);
    return () => clearTimeout(timer);
  }, [idle, panel, close]);

  // 欄の外を押したら閉じる。自動で出た欄は、記事の文に触れただけでは閉じず、ほかの操作に移ったときに閉じる
  // （AI チャットの面などに重ねて残さない）。書いた文があるときは閉じない。
  useEffect(() => {
    if (panel === "closed" || draft !== "" || busy !== "none") return;
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (button.current?.contains(target)) return;
      if (panelBox.current?.contains(target)) return;
      if (panel === "again" || target.closest("a, button, select, input"))
        close();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [panel, draft, busy, close]);

  function apply(result: KuraKeepResult): boolean {
    if (result.status !== "ok") return false;
    setIsKept(result.value.isKept);
    setNotes(result.value.notes);
    setError(null);
    return true;
  }

  async function press() {
    if (busy !== "none") return;
    if (isKept) {
      setError(null);
      setPanel("again");
      return;
    }
    touched.current = true;
    setError(null);
    setIsKept(true);
    setPanel("new");
    setBusy("keep");
    const result = await putKuraKeep(contentId, true);
    setBusy("none");
    if (apply(result)) return;
    setIsKept(false);
    // 欄も消す。もう書き始めていたら、文を消さずに欄を残す（送れば、入れてから一言が付く）。
    if (written.current === "") close();
    if (result.status === "failed") setError("MSG-084");
  }

  async function cancel() {
    setBusy("cancel");
    const result = await putKuraKeep(contentId, false);
    setBusy("none");
    if (apply(result)) {
      write("");
      close();
      button.current?.focus();
    } else if (result.status === "failed") setError("MSG-085");
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy !== "none" || draft.trim() === "") return;
    setBusy("note");
    setError(null);
    // 言い換えも、前後の空白を取ることもしない（本人の文のまま）。
    const result = await addKuraKeepNote(contentId, draft);
    setBusy("none");
    if (apply(result)) {
      write("");
      setPanel("sent");
      setHeld({ focus: false, pointer: false });
      // 端末のキーボードをしまう。
      if (document.activeElement instanceof HTMLElement)
        document.activeElement.blur();
    } else if (result.status === "failed") setError("MSG-086");
  }

  const open = panel !== "closed";
  const notices: BottomNotice[] =
    error === null || open
      ? []
      : [{ id: error, kind: "error", text: KURA_MESSAGES[error] }];
  const status = !isKept
    ? "まだ蔵に入っていません"
    : busy === "keep"
      ? "蔵に入れています…"
      : panel === "sent"
        ? "一言を付けました"
        : panel === "again"
          ? "蔵に入っています"
          : "蔵に入れました";
  const smallButton =
    "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-hud px-2 text-sm disabled:opacity-50";

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={
          isKept ? "蔵に入っています。一言を足すか取り消す" : "蔵に入れる"
        }
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        disabled={disabled}
        onClick={() => void press()}
        className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-hud-line disabled:opacity-50 ${isKept ? "text-hud-amber" : "text-hud-text"}`}
      >
        <KuraIcon filled={isKept} />
      </button>
      <BodyPortal>
        <BottomNotices notices={notices} onClose={() => setError(null)} />
        <AnimatePresence>
          {open && (
            <motion.section
              key="panel"
              ref={panelBox}
              id={panelId}
              aria-label="蔵"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              style={{ bottom: keyboardInset }}
              onFocus={() => setHeld((now) => ({ ...now, focus: true }))}
              onBlur={() => setHeld((now) => ({ ...now, focus: false }))}
              onPointerEnter={() =>
                setHeld((now) => ({ ...now, pointer: true }))
              }
              onPointerLeave={() =>
                setHeld((now) => ({ ...now, pointer: false }))
              }
              onKeyDown={(event) => {
                if (event.key !== "Escape" || event.nativeEvent.isComposing)
                  return;
                close();
                button.current?.focus();
              }}
              className="pointer-events-none fixed inset-x-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            >
              <div className="pointer-events-auto mx-auto flex max-w-md flex-col gap-1 rounded-hud border border-hud-line bg-hud-field p-2 text-hud-text shadow-2xl">
                <div className="flex items-center gap-1">
                  <p
                    role="status"
                    className="min-w-0 flex-1 pl-1 text-sm font-semibold"
                  >
                    {status}
                  </p>
                  {isKept && (
                    <button
                      type="button"
                      disabled={busy !== "none"}
                      onClick={() => void cancel()}
                      className={`${smallButton} text-hud-muted`}
                    >
                      取り消す
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={close}
                    className={`${smallButton} text-hud-muted`}
                  >
                    閉じる
                  </button>
                </div>
                {isKept && notes.length > 0 && (
                  <ul className="max-h-20 overflow-y-auto overscroll-contain px-1 text-sm text-hud-muted">
                    {notes.map((note) => (
                      <li
                        key={note.noteId}
                        className="break-words whitespace-pre-wrap"
                      >
                        {note.text}
                      </li>
                    ))}
                  </ul>
                )}
                <form
                  onSubmit={(event) => void send(event)}
                  className="flex gap-2"
                >
                  {/* 16 ピクセルより小さい字だと、iPhone が欄に入ったときに画面を拡大する。 */}
                  <input
                    type="text"
                    aria-label="一言"
                    placeholder="どこが気になった？"
                    autoComplete="off"
                    enterKeyHint="send"
                    maxLength={CAPTURE_TEXT_MAX_CHARS}
                    value={draft}
                    readOnly={busy === "note"}
                    onChange={(event) => {
                      write(event.target.value);
                      if (panel === "sent") setPanel("again");
                    }}
                    className="min-h-11 min-w-11 flex-1 rounded-hud border border-hud-line bg-hud-bg px-3 text-base placeholder:text-hud-muted"
                  />
                  <button
                    type="submit"
                    disabled={busy !== "none" || draft.trim() === ""}
                    className={`${smallButton} border border-hud-amber px-3 text-hud-amber`}
                  >
                    送る
                  </button>
                </form>
                {error !== null && (
                  <p role="alert" className="px-1 text-sm text-hud-warn">
                    {KURA_MESSAGES[error]}
                  </p>
                )}
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </BodyPortal>
    </>
  );
}

const subscribeNothing = () => () => undefined;

// body に出す。サーバで描くときと最初の描画では何も出さない（body が無いため）。
function BodyPortal({ children }: { children: ReactNode }) {
  const mounted = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );
  return mounted ? createPortal(children, document.body) : null;
}

// 端末のキーボードに隠れている高さ（ピクセル）。iPhone と iPad は、キーボードを出しても fixed の部品を
// 持ち上げないので、その分だけ欄を上げる。画面を指で拡大しているときは、見えている高さがキーボードと関係なく
// 縮むので上げない。
function keyboardInsetNow(): number {
  const view = window.visualViewport;
  if (!view || view.scale > 1.01) return 0;
  return Math.max(
    0,
    Math.round(window.innerHeight - view.height - view.offsetTop),
  );
}

function subscribeViewport(onChange: () => void): () => void {
  const view = window.visualViewport;
  view?.addEventListener("resize", onChange);
  view?.addEventListener("scroll", onChange);
  return () => {
    view?.removeEventListener("resize", onChange);
    view?.removeEventListener("scroll", onChange);
  };
}

function useKeyboardInset(active: boolean): number {
  const inset = useSyncExternalStore(
    subscribeViewport,
    keyboardInsetNow,
    () => 0,
  );
  return active ? inset : 0;
}
