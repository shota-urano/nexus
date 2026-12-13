import { ThinkingScreen } from "../../../screens/thinking/thinking-screen";
import { TopBar } from "../_frame/top-bar";

// SCR-020 Thinking の道 `/thinking`（DD-01 M01。BD-03 2章 遷移表、CR-038）。中身は M46 に任せる。
// ホームの円形 HUD の Essence から開く（CR-046 で Essence と Thinking のボタンをまとめた。もとは Q-146 の答えで Essence の次）。チャットの入口は置かない（Q-145 の答え）。
export default function ThinkingRoute() {
  return (
    <main>
      <TopBar title="Essence" />
      <ThinkingScreen />
    </main>
  );
}
