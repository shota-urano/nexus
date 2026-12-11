---
status: draft
範囲: デザインのリンクを残す（FN-065）、一覧と削除（FN-066）、tastebank への提供と解析済みの受信（IF-021。FN-067）、Designs の画面（SCR-021）と Library の行、Android の共有の受け口とブックマークレット。CR-043
---

# 22. デザインのリンク（Designs）仕様

**親**: [`00-overview.md`](./00-overview.md) ｜ **担当**: Backend、Frontend ｜ **範囲**: デザインのリンクを残す（FN-065）、一覧と削除（FN-066）、tastebank への提供と解析済みの受信（IF-021。FN-067）、Designs の画面（SCR-021）と Library の行、Android の共有の受け口とブックマークレット。CR-043

設計の正本は `docs/upstream/` の上流工程の書類である。この仕様書は、DD-11 実装単位一覧が書き出した実装への引き渡しで、設計の中身を書き写さず、書類と節で指す。CR-043（2026-12-11 RD-01 SH01 の決定「作って」。コーディネーター経由）で足した。

## 1. 目的

本人が気になったデザインのリンク（1つのサイト、デザイン一覧、コンポーネント一覧）を、スマートフォンからでも手間なく NEXUS に残し、tastebank が読んで AI で解析し、本人のデザイン集にできるようにする（REQ-055、REQ-056）。

## 2. 入出力

入力: 本人の URL と一言のメモと種類（`PostDesignLinkBody`）、Android の共有とブックマークレットの道の値（`url`、`text`、`title`）、tastebank の解析済みの印（`MarkDesignLinksAnalyzedBody`）。出力: DD-04 のデザインのリンクの5つの operation の応答、Designs の画面、Library の上の「Designs」の行。

## 3. 処理詳細

- DD-02 FN-065〜FN-067、2章 C16、C17。
- 画面の見た目: BD-03 SCR-021、SCR-009（A04）。撮った画像を本人が見て確かめる。

## 4. 設定値・確定値

- URL は `http://` か `https://` で始まる 2,048 文字まで。メモは500文字まで。種類は site、gallery、components、other か空（RD-03 R60）。
- 同じ URL は作らずに前のリンクを返す（Q-157）。本人は消せる。確認は出さない（Q-159）。
- 一覧は500件まで。tastebank に渡すのは古い順に100件まで、印は1回に100件まで、本文は 64 KiB まで。一言の結果は1,000文字まで。
- 入口は Library の上の行。ホームの円形 HUD には置かない（Q-158）。Explore の検索と AI に質問の対象にしない（Q-160）。
- 配信元 tastebank の鍵は IF-021 だけに使える（Q-156）。鍵は本人が FN-024（`sender-key issue tastebank`）で作る。

## 5. インターフェース

DD-04 `listDesignLinks`、`postDesignLink`、`deleteDesignLink`、`listDesignLinksForSender`、`markDesignLinksAnalyzed`（`docs/api/openapi.yaml`）。PWA の manifest の `share_target`（DD-01 M01）。

## 6. エラー処理

MSG-003、MSG-019、MSG-020、MSG-032〜MSG-034、MSG-078〜MSG-080（BD-09 1.1）。DD-06 E01〜E05、E08、E16。

## 7. スコープ外

tastebank の側の作業（リンクを読んで AI で解析し、デザイン集に足し、印を返す処理）。鍵の発行と本番への入れ直し（本人の作業。OP02）。iPad の Safari の共有のメニューから送る口（Q-158）。

## 8. 関連仕様

- [`00-overview.md`](./00-overview.md)
- [`03-auth-and-admin.md`](./03-auth-and-admin.md)
- [`07-contents.md`](./07-contents.md)

## 9. 実装単位

- [ ] [Backend] マイグレーション `0012-design-link.sql`（`sender_key` に tastebank、`design_link`、`design_link_pending_ix`）、配信元 tastebank（IF-021 だけ）、M22 の読み書き、M47 のリンクを残す・一覧・消す・渡す・印を残す、入口の5つの operation を作り、`docs/api/openapi.yaml` に足す（FN-065〜FN-067、DD-01 M10・M11・M12・M22・M47、DD-02、DD-03、DD-04、BD-06 IF-021、CR-043、Q-156、Q-157、Q-159、Q-160）
  - 受け入れ基準: DD-10 TC211、TC212、TC213、TC214、TC102 が通る
- [ ] [Frontend] Designs の画面（M48。`/designs`。URL・メモ・種類の欄、貼る、残す、一覧、消す、ほかの入れ方）、Library の上の「Designs」の行（M05）、manifest の `share_target`（M01）を作る（FN-065、FN-066、DD-01 M01・M05・M48、BD-03 SCR-021、SCR-009、Q-157、Q-158、Q-159、Q-160、CR-043）
  - 受け入れ基準: DD-10 TC215 が通る; 幅 390 ピクセルと iPad の幅（1180 ピクセル）で撮った画面を本人が見て確かめる
- [ ] [人間] 本番に入れ直し（OP02）、`sender-key issue tastebank` で鍵を作って tastebank に入れ、tastebank にリンクを読んで印を返す処理を作り、本番でスマートフォンから残したリンクが tastebank に渡って解析済みになることを確かめる（IF-021、BD-11、CR-043）
  - 受け入れ基準: RD-15 AC55、AC56 を本番で確かめる
