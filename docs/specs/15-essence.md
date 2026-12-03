---
status: draft
範囲: 本質（sharpen の教養レーン）の受け取り（IF-002 の lane=liberal と4コマの画像）、sharpen が読む答え（IF-003）、採点の受け取り（IF-006）、Essence の一覧と学習の API と画面（SCR-012、SCR-013）、ホームの Essenceのセグメントとカード（SCR-001）。CR-026
---

# 15. 本質の画面と受け取り 仕様

**親**: [`00-overview.md`](./00-overview.md) ｜ **担当**: Frontend、Backend ｜ **範囲**: 本質（sharpen の教養レーン）の受け取り（IF-002 の lane=liberal と4コマの画像）、sharpen が読む答え（IF-003）、採点の受け取り（IF-006）、Essence の一覧と学習の API と画面（SCR-012、SCR-013）、ホームの Essenceのセグメントとカード（SCR-001）。CR-026

設計の正本は `docs/upstream/` の上流工程の書類である。この仕様書は、DD-11 実装単位一覧が書き出した実装への引き渡しで、設計の中身を書き写さず、書類と節で指す。CR-026（2026-11-29 RD-01 SH01 が承認）で足した。

## 1. 目的

sharpen の教養レーンを、英語と同じ形で NEXUS で解けるようにする（REQ-033〜REQ-035）。本人は4コマとレッスンを読み、気づく問題に答えて ○△× を付けずに完了し、sharpen が返した採点を読む。sharpen は答えを NEXUS から読み、採点を NEXUS に返す。ホームの円形 HUD に本質を足す（REQ-018）。

## 2. 入出力

入力: sharpen の本質のセット（`EssenceSetPayload`）、4コマの画像（JPEG か PNG）、採点（`EssenceGradingPayload`）、端末の答え（`answers`）。出力: DD-04 の本質の operation の応答と画面（M35）。

## 3. 処理詳細

- DD-02 FN-007 手順 7、FN-013 手順 5、FN-020（`essence` と MSG-016、MSG-052）、FN-029〜FN-033、3章 P07（本質）。
- 既読と保存と開いた日時は 07-contents の `setRead`、`setSaved`、`markOpened` を使う。
- AI に質問は 10-chat の AI チャットの面 M06 を、対象 `page` とその教材の内容 ID で開く。
- 画面の見た目: BD-03 SCR-012、SCR-013、SCR-001（3.2 本質のアイコン、O01、O09、O11）。本質のアイコンと色と4コマの見せ方は、撮った画像を本人が見て決める。

## 4. 設定値・確定値

- 本質のセットは英語と同じ道 `POST /api/learning/sets` で `lane` が `liberal`（Q-106、Q-111 の答え）。上限 256 KiB。問題番号は整数。
- 4コマの画像は 2 MiB まで、JPEG か PNG（Q-107 の答え。BD-06 IF-002 3.3）。採点の本文は 64 KiB まで、返しの文は 4,000 文字まで（BD-06 IF-006 3.2）。
- 本人は ○△× を付けない（RD-03 R27）。完了の前は問題の答えの例と観点（`answerMd`）を返さない（DD-02 FN-032）。
- 種類のコードは `essence`、画面の名前は「Essence」（Q-111 の答え）。HUD は8つのセグメントで、本質は English の次（Q-104 の答え）。
- sharpen の未着は今日の英語と本質の内容で決める（MSG-016、MSG-052。BD-11 M01）。

## 5. インターフェース

DD-04 `postEnglishSet`、`getEnglishSetForSender`、`getEnglishResult`（`lane=liberal`）、`putEssenceImage`、`putEssenceGrading`、`listEssenceSets`、`getEssenceSet`、`putEssenceAnswer`、`getEssenceImage`、`getHome`（`essence`）（`docs/api/openapi.yaml`）。画面の道 `/essence`、`/essence/{contentId}`。

## 6. エラー処理

MSG-019、MSG-006、MSG-007、MSG-033〜MSG-035、MSG-051〜MSG-053（BD-09 1.1）。DD-06 E01〜E05、E08、E16。

## 7. スコープ外

sharpen の送り先と読み先の直し（`deliver.sh`、`nexus.py`、`grade-today` の `fetch.py`・`writeback.py`、`carryover.sh`、`status.sh`、`docs/教養レーン.md`）は sharpen の側の作業。cerebellum にある今までの教養の記録は取り込まない（Q-110 の答え）。

## 8. 関連仕様

- [`00-overview.md`](./00-overview.md)
- [`05-ingest.md`](./05-ingest.md)
- [`07-contents.md`](./07-contents.md)
- [`09-english.md`](./09-english.md)
- [`10-chat.md`](./10-chat.md)
- [`11-home.md`](./11-home.md)

## 9. 実装単位

- [x] [Backend] マイグレーション `0004-essence.sql`（`essence_set`、`essence_answer`、索引 `content_essence_date_uq`）と M22 の読み書きを作る（ENT-016、ENT-017、DD-03 2.2・3章・5章、DD-01 M21・M22、CR-026）
  - 受け入れ基準: Web サーバの起動の処理で `0004` が当たり、既存のテスト（TC154 を含む）が通るまま
- [x] [Backend] 本質のセットの受け取り（`postEnglishSet` の `lane=liberal`）、sharpen が読むセットと答え（`getEnglishSetForSender`、`getEnglishResult` の `lane=liberal`）、4コマの画像の受け取り `putEssenceImage`、採点の受け取り `putEssenceGrading` を M36 と入口 M11 に作り、sharpen の鍵で IF-006 を使えるようにし、`docs/api/openapi.yaml` に足す（FN-007、FN-013、FN-029、FN-030、DD-01 M11・M12・M14・M36、DD-02、DD-04、BD-06 IF-002 3.3・IF-003・IF-006、CR-026）
  - 受け入れ基準: DD-10 TC158、TC159、TC160、TC161、TC102 が通る
- [x] [Backend] 本質の端末の API（`listEssenceSets`、`getEssenceSet`、`putEssenceAnswer`、`getEssenceImage`）、ホームの `essence` と未着（MSG-016、MSG-052）、AI チャットに渡す内容（`answerMd` を除く）を作り、`docs/api/openapi.yaml` に足す（FN-020、FN-031〜FN-033、FN-015、DD-01 M11・M19・M36、DD-02 FN-020・FN-032・FN-033・P07、DD-04、CR-026）
  - 受け入れ基準: DD-10 TC162、TC163、TC102、TC80〜TC83 が通る
- [x] [Frontend] Essence の一覧 SCR-012 と Essence の学習 SCR-013（M35。4コマは今日の問いの後、○△× を付けずに完了、採点の段に答えの例と観点と返った採点か採点待ち）、道 `/essence` と `/essence/{contentId}`（M01）、一覧の種類の印（本質）を作る（FN-031〜FN-033、DD-01 M01・M05・M08・M35、BD-03 SCR-012・SCR-013、CR-026）
  - 受け入れ基準: DD-10 TC164 が通る; 幅 390 ピクセルと iPad の幅（1180 ピクセル）で撮った画面を本人が見て確かめる
- [x] [Frontend] ホームの円形 HUD（M02）を8つのセグメントにして本質を English の次に足し、Essence のカードに単元の名前と「未完了」「採点待ち」「採点済み」と MSG-052 を出し、カードを押すと `/essence` へ移る（SCR-001-O01・O09・O11、DD-01 M02、BD-03 SCR-001、Q-104、CR-026）
  - 受け入れ基準: DD-10 TC165、TC114、TC143 が通る; 幅 390 ピクセルと iPad の幅（1180 ピクセル）で撮ったホームを本人が見て、本質のアイコンと色を確かめる
- [x] [Frontend] Essence の学習（SCR-013）の3つの段の下に「保存」「保存を外す」（SCR-013-A08）と「未読に戻す」（SCR-013-A12。既読のときだけ）を置き、押すと `setSaved`・`setRead` を呼んで言葉を替える。失敗は MSG-003。今は設計にあるこの2つの操作が置かれていない（FN-005、FN-006、DD-01 M35、BD-03 SCR-013、BD-09 4章、CR-035）
  - 受け入れ基準: DD-10 TC192 が通る
- [x] [Frontend] Essence の学習（SCR-013）を英語の学習とそろえて直す。「AI に質問」（SCR-013-A09）を上の帯から外して画面の右下に固定する。上の帯に一覧（`/essence`）へ戻る「一覧へ」を置く。「保存」「保存を外す」（A08）の言葉を「Library に保存」「Library から外す」にして横に説明を出し、「未読に戻す」（A12）を外す。返った採点の ○△× をアンバーにする（BD-03 SCR-013、DD-01 M01・M35、CR-041）
  - 受け入れ基準: `tests/09-english-cr041.test.tsx`、`tests/09-english-study-state.test.tsx` が通る; スマートフォン、iPad、PC の幅で撮った画面を本人が見て確かめる
- [x] [Frontend] Essence の学習（SCR-013）の2回目の直し。英語の学習とそろえて「Library に保存」をやめ、枠をアンバーにし、段の印を押して移れるようにし（採点の段の印は完了したことのある教材だけ）、問題の段の下の「教材へ戻る」をやめる（BD-03 SCR-013、DD-10 TC192、CR-041）
  - 受け入れ基準: `tests/09-english-cr041.test.tsx` が通る; スマートフォン、iPad、PC の幅で撮った画面を本人が見て確かめる
- [x] [Backend][Frontend] 「先に考える」問題を教材の段の中で答える形（CR-042）。本質のセットの問題に任意の `phase`（before / after。ほかは 400）を受け、before があるのに教材の区切りの行（`## 問1に答えたあとで読む`）が無いセットは 400 で断る。`getEssenceSet` の問題に `phase` を返す。画面は before の問題を題材のすぐ下に答えの欄つきで出し、「答えて続きを読む」を押すまで区切りの行から下を出さない。押した後は答えを読むだけにする（BD-03 SCR-013、BD-06 IF-002 3.3、DD-02 FN-007・FN-032、DD-04、DD-10 TC210、CR-042）
  - 受け入れ基準: DD-10 TC210、TC158、TC162、TC164 が通る; スマートフォン、iPad、PC の幅で撮った画面（`prototype/shots/cr042-*`）を本人が見て確かめる
