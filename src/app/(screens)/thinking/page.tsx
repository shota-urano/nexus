import { ThinkingScreen } from "../../../screens/thinking/thinking-screen";
import { TopBar } from "../_frame/top-bar";

// SCR-020 Thinking の道 `/thinking`（DD-01 M01。BD-03 2章 遷移表、CR-038）。中身は M46 に任せる。
// ホームの円形 HUD の Essence の次から開く（Q-146 の答え）。チャットの入口は置かない（Q-145 の答え）。
export default function ThinkingRoute() {
  return (
    <main>
      <TopBar title="Thinking" />
      <ThinkingScreen />
    </main>
  );
}
