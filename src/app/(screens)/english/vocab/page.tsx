import { VocabScreen } from "../../../../screens/vocab/vocab-screen";
import { TopBar } from "../../_frame/top-bar";

// SCR-018 単語帳の道 `/english/vocab`（DD-01 M01。BD-03 2章 遷移表。CR-034）。中身は M42 に任せる。
// ホームの円形 HUD には置かず、English の一覧（SCR-004）の先頭の行から開く（V3 の答え）。
export default function VocabRoute() {
  return (
    <main>
      <TopBar title="English 単語帳" />
      <VocabScreen />
    </main>
  );
}
