// 英語の読み上げ（DD-01 M42。BD-03 SCR-018。CR-034）。sharpen の単語帳（`apps/vocab/index.html`）の決まりをそのまま移す。
// - 端末のブラウザの読み上げ（Web Speech API）を使う。音声のファイルもサーバも要らない。使えない端末では何もしない。
// - 英語の声のうち、おもしろ系の声（Albert・Bad News など）を外し、高音質版（Premium・Enhanced・Google）を先に選ぶ。
// - iPhone の Safari は開いた直後だと声の一覧が空なので、一覧が届くのを最大2秒待つ。

const GOOD_VOICES = [
  "Google US English",
  "Ava",
  "Zoe",
  "Allison",
  "Evan",
  "Nathan",
  "Tom",
  "Susan",
  "Alex",
  "Samantha",
  "Karen",
  "Daniel",
  "Moira",
];
const NOVELTY =
  /Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Junior|Ralph|Kathy|Grandma|Grandpa|Eddy|Flo|Reed|Rocko|Sandy|Shelley/i;

function pickVoice(): SpeechSynthesisVoice | null {
  const english = speechSynthesis
    .getVoices()
    .filter(
      (voice) => /^en[-_]/i.test(voice.lang) && !NOVELTY.test(voice.name),
    );
  const score = (voice: SpeechSynthesisVoice) =>
    (/premium|enhanced|プレミアム|拡張|^Google/i.test(voice.name) ? 0 : 1) *
      100 +
    (voice.lang.replace("_", "-") === "en-US" ? 0 : 50) +
    (GOOD_VOICES.findIndex((name) => voice.name.includes(name)) + 1 || 40);
  return english.sort((a, b) => score(a) - score(b))[0] ?? null;
}

let voice: SpeechSynthesisVoice | null = null;

export function speechAvailable(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function loadVoice(): Promise<SpeechSynthesisVoice | null> {
  return new Promise((resolve) => {
    if (!speechAvailable()) {
      resolve(null);
      return;
    }
    const done = () => {
      voice = pickVoice();
      resolve(voice);
    };
    if (speechSynthesis.getVoices().length > 0) {
      done();
      return;
    }
    speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 2000);
  });
}

export async function speak(text: string): Promise<void> {
  try {
    if (!speechAvailable()) return;
    if (voice === null) await loadVoice();
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voice?.lang ?? "en-US";
    utterance.rate = 0.9;
    if (voice !== null) utterance.voice = voice;
    speechSynthesis.speak(utterance);
  } catch {
    // 読み上げられなくても、ほかの操作は続ける。
  }
}
