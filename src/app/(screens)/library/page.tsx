import { DesignsEntry } from "../../../screens/designs/designs-entry";
import { LibraryScreen } from "../../../screens/lists/library-screen";
import { TopBar } from "../_frame/top-bar";

// SCR-009 Library の道 `/library`（DD-01 M01）。中身は M05 に任せる。
// 上に Designs（SCR-021）を開く行を置く（SCR-009-A04。CR-043）。
export default function LibraryRoute() {
  return (
    <main>
      <TopBar title="Library" />
      <DesignsEntry />
      <LibraryScreen />
    </main>
  );
}
