import { EnglishListScreen } from "../../../screens/english/english-list-screen";
import { VocabEntry } from "../../../screens/vocab/vocab-entry";
import { TopBar } from "../_frame/top-bar";

// SCR-004 英語の教材の一覧の道 `/english`（DD-01 M01）。中身は M04 に任せる。
// 先頭に単語帳の行（M42。CR-034）を置く。
export default function EnglishListRoute() {
  return (
    <main>
      <TopBar title="English" />
      <VocabEntry />
      <EnglishListScreen />
    </main>
  );
}
