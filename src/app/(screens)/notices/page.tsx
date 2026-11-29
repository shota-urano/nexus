import { NoticesScreen } from "../../../screens/notices/notices-screen";
import { TopBar } from "../_frame/top-bar";

// SCR-017 知らせの一覧の道 `/notices`（DD-01 M01。BD-03 2章 遷移表、CR-033）。中身は M40 に任せる。
// ホームの円形 HUD には置かず、ホームの上の知らせの行と、Inbox・Explore・Library の行から開く（Q-122 の AI の案）。
export default function NoticesRoute() {
  return (
    <main>
      <TopBar title="知らせ" />
      <NoticesScreen />
    </main>
  );
}
