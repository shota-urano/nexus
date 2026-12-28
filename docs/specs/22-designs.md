---
status: draft
範囲: デザインのリンクを残す（FN-065）、一覧と削除（FN-066）、vogue への提供と解析済みの受信（IF-021。FN-067）、Designs の画面（SCR-021）と Library の行、Android の共有の受け口とブックマークレット。CR-043。vogue の解析結果の受信（IF-022。FN-068）と、テイスト別の並びとデザインの詳細（FN-069。SCR-021、SCR-022）。CR-044。パーツ図鑑の受信（IF-023。FN-070）と表示（FN-071。SCR-021）。CR-045
---

# 22. デザインのリンク（Designs）仕様

**親**: [`00-overview.md`](./00-overview.md) ｜ **担当**: Backend、Frontend ｜ **範囲**: デザインのリンクを残す（FN-065）、一覧と削除（FN-066）、vogue への提供と解析済みの受信（IF-021。FN-067）、Designs の画面（SCR-021）と Library の行、Android の共有の受け口とブックマークレット。CR-043。vogue の解析結果の受信（IF-022。FN-068）と、テイスト別の並びとデザインの詳細（FN-069。SCR-021、SCR-022）。CR-044。パーツ図鑑の受信（IF-023。FN-070）と表示（FN-071。SCR-021）。CR-045

設計の正本は `docs/upstream/` の上流工程の書類である。この仕様書は、DD-11 実装単位一覧が書き出した実装への引き渡しで、設計の中身を書き写さず、書類と節で指す。CR-043（2026-12-11 RD-01 SH01 の決定「作って」。コーディネーター経由）で足した。CR-044（2026-12-12 RD-01 SH01 の決定。コーディネーター経由）で、vogue の解析結果を NEXUS の中でテイスト別に見ることを足した。CR-045（2026-12-12 RD-01 SH01 の要望。コーディネーター経由）で、パーツ図鑑（パーツごとの名前と実例）を足した。

## 1. 目的

本人が気になったデザインのリンク（1つのサイト、デザイン一覧、コンポーネント一覧）を、スマートフォンからでも手間なく NEXUS に残し、vogue が読んで AI で解析し、本人のデザイン集にできるようにする（REQ-055、REQ-056）。本人が入れたリンクと vogue が集めたサイトの解析結果を、NEXUS の中でテイスト別に見られるようにする（REQ-057。CR-044）。

## 2. 入出力

入力: 本人の URL と一言のメモと種類（`PostDesignLinkBody`）、Android の共有とブックマークレットの道の値（`url`、`text`、`title`）、vogue の解析済みの印（`MarkDesignLinksAnalyzedBody`）、vogue の解析結果（`PutDesignEntryBody`。CR-044）。出力: DD-04 のデザインのリンクの5つの operation と解析結果の4つの operation（CR-044）の応答、Designs の画面（テイスト別と入れたリンク）とデザインの詳細、Library の上の「Designs」の行。

## 3. 処理詳細

- DD-02 FN-065〜FN-069、2章 C16〜C18。
- 画面の見た目: BD-03 SCR-021、SCR-022、SCR-009（A04）。撮った画像を本人が見て確かめる。

## 4. 設定値・確定値

- URL は `http://` か `https://` で始まる 2,048 文字まで。メモは500文字まで。種類は site、gallery、components、other か空（RD-03 R60）。
- 同じ URL は作らずに前のリンクを返す（Q-157）。本人は消せる。確認は出さない（Q-159）。
- 一覧は500件まで。vogue に渡すのは古い順に100件まで、印は1回に100件まで、本文は 64 KiB まで。一言の結果は1,000文字まで。
- 入口は Library の上の行。ホームの円形 HUD には置かない（Q-158）。Explore の検索と AI に質問の対象にしない（Q-160）。
- 解析結果は件の名前で作るか置き換える。本人のリンクの分は `nexus-{designId}`（Q-161）。スクリーンショットは JPEG か WebP で 300 KiB まで、目安は横 720 ピクセルで 100 KiB 前後（Q-162）。本文は 512 KiB まで。一覧は3,000件まで。
- 画面は「テイスト別」（初め）と「入れたリンク」のタブ。詳細は `/designs/entries/{entryId}`（Q-163）。リンクを消すと解析結果も消す。vogue が集めたものは消さない（Q-164）。種類の名前は「詳細」「一覧」「コンポーネント一覧」「その他」、「解析待ち」（Q-165）。
- パーツ図鑑はパーツの名前で作るか置き換え、実例は1〜6枚を全部入れ替える。画像は1枚 300 KiB まで、本文は 2.5 MiB まで（Q-166）。画面は Designs の3つ目のタブ「パーツ図鑑」（道 `/designs?tab=parts`）。実例は解析結果があれば SCR-022 へ、無ければ元のサイトを別のタブで開く（Q-167）。
- 配信元 vogue の鍵は IF-021、IF-022、IF-023 だけに使える（Q-156、CR-044、CR-045）。鍵は本人が FN-024（`sender-key issue vogue`）で作る。

## 5. インターフェース

DD-04 `listDesignLinks`、`postDesignLink`、`deleteDesignLink`、`listDesignLinksForSender`、`markDesignLinksAnalyzed`、`listDesignEntries`、`getDesignEntry`、`getDesignEntryScreenshot`、`putDesignEntry`（CR-044）、`listDesignParts`、`getDesignPartImage`、`putDesignPart`（CR-045）（`docs/api/openapi.yaml`）。vogue に渡す形は BD-06 IF-022 3.2。PWA の manifest の `share_target`（DD-01 M01）。

## 6. エラー処理

MSG-003、MSG-019、MSG-020、MSG-032〜MSG-034、MSG-078〜MSG-083（BD-09 1.1。MSG-081、MSG-082 は CR-044、MSG-083 は CR-045）。DD-06 E01〜E05、E08、E16。

## 7. スコープ外

vogue の側の作業（リンクを読んで AI で解析し、デザイン集に足し、印を返す処理と、解析結果とスクリーンショットを縮めて IF-022 で送る処理。CR-044）。鍵の発行と本番への入れ直し（本人の作業。OP02）。iPad の Safari の共有のメニューから送る口（Q-158）。

## 8. 関連仕様

- [`00-overview.md`](./00-overview.md)
- [`03-auth-and-admin.md`](./03-auth-and-admin.md)
- [`07-contents.md`](./07-contents.md)

## 9. 実装単位

- [x] [Backend] マイグレーション `0012-design-link.sql`（`sender_key` に vogue、`design_link`、`design_link_pending_ix`）、配信元 vogue（IF-021 だけ）、M22 の読み書き、M47 のリンクを残す・一覧・消す・渡す・印を残す、入口の5つの operation を作り、`docs/api/openapi.yaml` に足す（FN-065〜FN-067、DD-01 M10・M11・M12・M22・M47、DD-02、DD-03、DD-04、BD-06 IF-021、CR-043、Q-156、Q-157、Q-159、Q-160）
  - 受け入れ基準: DD-10 TC211、TC212、TC213、TC214、TC102 が通る
- [x] [Frontend] Designs の画面（M48。`/designs`。URL・メモ・種類の欄、貼る、残す、一覧、消す、ほかの入れ方）、Library の上の「Designs」の行（M05）、manifest の `share_target`（M01）を作る（FN-065、FN-066、DD-01 M01・M05・M48、BD-03 SCR-021、SCR-009、Q-157、Q-158、Q-159、Q-160、CR-043）
  - 受け入れ基準: DD-10 TC215 が通る; 幅 390 ピクセルと iPad の幅（1180 ピクセル）で撮った画面を本人が見て確かめる
- [ ] [人間] 本番に入れ直し（OP02）、`sender-key issue vogue` で鍵を作って vogue に入れ、vogue にリンクを読んで印を返す処理を作り、本番でスマートフォンから残したリンクが vogue に渡って解析済みになることを確かめる（IF-021、BD-11、CR-043）
  - 受け入れ基準: RD-15 AC55、AC56 を本番で確かめる
- [x] [Backend] マイグレーション `0013-design-entry.sql`（`design_entry`、`design_entry_received_ix`）、配信元 vogue に IF-022、M22 の読み書き、M47 の解析結果を受ける・一覧・詳細・画像とリンクを消すときに解析結果も消すこと、`DesignLink` の `entryId`、入口の4つの operation を作り、`docs/api/openapi.yaml` に足す（FN-068、FN-069、FN-066、DD-01 M10・M11・M12・M22・M47、DD-02、DD-03、DD-04、BD-06 IF-022、CR-044、Q-161、Q-162、Q-164）
  - 受け入れ基準: DD-10 TC216、TC217、TC218、TC211〜TC214、TC102 が通る
- [x] [Frontend] Designs の画面（M48）を「テイスト別」（テイストの名前、スクリーンショットの並び）と「入れたリンク」（種類の名前と解析待ち）に分け、デザインの詳細（SCR-022。`/designs/entries/{entryId}`）を作る（FN-069、DD-01 M01・M48、BD-03 SCR-021、SCR-022、CR-044、Q-163、Q-165）
  - 受け入れ基準: DD-10 TC219、TC220、TC215 が通る; 幅 390 ピクセルと iPad の幅（1180 ピクセル）で撮った画面を本人が見て確かめる
- [ ] [人間] 本番に入れ直し（OP02）、vogue に解析結果を IF-022 で送る処理を作り、集めた約1,000件を送って、本番の Designs でテイスト別に見られることを確かめる（IF-022、BD-11、CR-044）
  - 受け入れ基準: RD-15 AC57 を本番で確かめる
- [x] [Backend] マイグレーション `0014-design-part.sql`（`design_part`、`design_part_example`）、配信元 vogue に IF-023、M22 の読み書き、M47 のパーツを受ける・パーツ図鑑・実例の画像、入口の3つの operation を作り、`docs/api/openapi.yaml` に足す（FN-070、FN-071、DD-02、DD-03、DD-04、BD-06 IF-023、CR-045、Q-166）
  - 受け入れ基準: DD-10 TC221、TC222、TC223、TC102 が通る
- [x] [Frontend] Designs の画面（M48）に「パーツ図鑑」のタブ（名前の並び、パーツごとの名前・英語の名前・説明・実例）を足す（FN-071、BD-03 SCR-021、CR-045、Q-167）
  - 受け入れ基準: DD-10 TC224 が通る; 幅 390 ピクセルと iPad の幅（1180 ピクセル）で撮った画面を本人が見て確かめる
- [ ] [人間] 本番に入れ直し（OP02）、vogue がパーツ図鑑を IF-023 で送り、本番の Designs の「パーツ図鑑」でパーツごとの実例を見られることを確かめる（IF-023、BD-11、CR-045）
- [x] [Frontend] Designs の画面（M48）に4つ目のタブ「頼み方」（道 `/designs?tab=prompts`）を足す。1件ごとに画像、名前、呼び方、頼み方の文、残す言葉とその役目、応用の例を出し、種類で絞り、文をコピーできる。中身は `src/screens/designs/prompt-catalog.ts` と `public/img/designs/` に持ち、DB と API は使わない（2026-12-28 本人の承諾。コーディネーター経由）
  - 受け入れ基準: `tests/22-designs-prompts-screen.test.tsx` が通る; 幅 390、820、1280 ピクセルで撮った画面を本人が見て確かめる

## 10. 頼み方に1件足す手順

1. 画像を1枚か2枚、`public/img/designs/` に置く。名前は `prompt_{中身}_001.jpg` のように版の番号で終える（webp、png も可）。横 1,200 ピクセル、横と縦は 16:10 か 16:9、1枚 300 KiB までを目安にする。切り抜く前の単色の背景（マゼンタなど）は残さず、透明にする。
2. `src/screens/designs/prompt-catalog.ts` の `PROMPT_EXAMPLES` に1件足す。頼み方の文の中では、残す言葉を `*…*`、入れ替える所を `【…】` で囲む（コピーする文からは記号が消える）。`source` は、実際に使った文なら `used`、あとからまとめた文なら `rebuilt`、短くした文なら `shortened` にする。
3. `make verify` を通す。画像を差し替えるときは、名前の番号を上げる（`_002`）。
