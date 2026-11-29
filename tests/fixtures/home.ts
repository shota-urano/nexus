import type { Home } from "../../src/contracts/home";

// ホームの応答（`docs/api/openapi.yaml` の `Home`）は `research`（必須）を持つ（11-home。CR-020、CR-021）。
// 画面の型 M10（src/contracts/home.ts）に `research` が足される前でも後でも、テストの値を同じ形で書けるようにする。
// 本質のカードの値 `essence`（CR-026）は、足す前に書いたテストの値では省ける（画面は無いのと同じに扱う）。
export type HomeWithResearch = Omit<Home, "research" | "essence"> & {
  research: { unreadCount: number };
  essence?: Home["essence"];
};
