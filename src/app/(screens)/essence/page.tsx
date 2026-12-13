import { EssenceListScreen } from "../../../screens/essence/essence-list-screen";
import { TopBar } from "../_frame/top-bar";

// SCR-012 本質の一覧の道 `/essence`（DD-01 M01。CR-026）。中身は M35 に任せる。
// CR-046 からは、これまでの教材を読む場所（`/thinking` の下の道から開く）。
export default function EssenceListRoute() {
  return (
    <main>
      <TopBar title="Essence の記録" />
      <EssenceListScreen />
    </main>
  );
}
