---
status: draft
範囲: チャットからの書き残し（/memo・/try・/neta。FN-043）、brain-harness が読む口（IF-013。FN-044）、AI チャットの画面の書き残し（SCR-006）。CR-031
---

# 16. チャットからの書き残し 仕様

**親**: [`00-overview.md`](./00-overview.md) ｜ **担当**: Backend、Frontend ｜ **範囲**: チャットからの書き残し（/memo・/try・/neta。FN-043）、brain-harness が読む口（IF-013。FN-044）、AI チャットの画面の書き残し（SCR-006）。CR-031

設計の正本は `docs/upstream/` の上流工程の書類である。この仕様書は、DD-11 実装単位一覧が書き出した実装への引き渡しで、設計の中身を書き写さず、書類と節で指す。CR-031（2026-11-29 RD-01 SH01 が承認）で足した。

## 1. 目的

本人が NEXUS で読んでいる途中に、AI チャットで `/memo`・`/try`・`/neta` から書いて送ると、AI に渡さずに書き残しとして残し（REQ-042）、brain-harness が取りに来て本人の知見のリポジトリに書き足せるようにする（REQ-043）。チャットの AI に書き込みの道具は渡さない（NFR-016）。

## 2. 入出力

入力: 端末の書き残し（`PostCaptureBody`）、brain-harness の受け取り（`captureIds`）。出力: DD-04 `postCapture`、`listCapturesForSender`、`markCapturesTaken` の応答と、AI チャットの「残した」の行。

## 3. 処理詳細

- DD-02 FN-043、FN-044、FN-015（コマンドで始まる質問を断る。FN-043 手順 6）。
- 内容の写しは 3章 P07 手順 3 の種類ごとの組み立て（M14）を使う。
- 画面の見た目: BD-03 SCR-006（O05 コマンドの候補、O06 残した、A08、A09）。撮った画像を本人が見て確かめる。

## 4. 設定値・確定値

- コマンドは文の先頭の空白の後の `/memo`、`/try`、`/neta` で、その後が空白か文の終わり（M10）。
- 本人の文は 4,000 文字まで。内容の写しは 20,000 文字で切る。一度に渡すのは100件まで。受け取りの本文は 16 KiB まで。
- `/memo` は内容を開いているとき（会話に対象があるとき）だけ（Q-112 の答え）。書き残しは会話に入れない（Q-113）。`/neta` の画像は扱わない（Q-114）。`/` でコマンドの候補を出す（Q-115）。渡した後も消さない（Q-116）。
- 配信元 brain-capture の鍵は IF-013 だけに使える。鍵は本人が FN-024（`sender-key issue brain-capture`）で作る。

## 5. インターフェース

DD-04 `postCapture`、`listCapturesForSender`、`markCapturesTaken`（`docs/api/openapi.yaml`）。`postQuestion` は3つのコマンドで始まる文を 400 で断る。

## 6. エラー処理

MSG-019、MSG-032〜MSG-034、MSG-054〜MSG-056（BD-09 1.1）。DD-06 E01〜E05、E07、E08、E16。

## 7. スコープ外

brain-harness が取りに来て `memo/`、`reference/試したいこと.md`、`reference/ネタ帳.md` に書き足し、受け取りを返す処理（brain-harness の側の作業）。鍵の発行（本人の作業）。

## 8. 関連仕様

- [`00-overview.md`](./00-overview.md)
- [`03-auth-and-admin.md`](./03-auth-and-admin.md)
- [`10-chat.md`](./10-chat.md)

## 9. 実装単位

- [x] [Backend] マイグレーション `0005-capture.sql`（`sender_key` に brain-capture、`capture`、`capture_pending_ix`）、配信元 brain-capture（IF-013 だけ）、M22 の読み書き、M37 の書き残しを残す・渡す・受け取りを残す、入口 `postCapture`・`listCapturesForSender`・`markCapturesTaken`、`postQuestion` のコマンドの断りを作り、`docs/api/openapi.yaml` に足す（FN-043、FN-044、FN-015、DD-01 M10・M11・M12・M22・M37、DD-02、DD-03、DD-04、BD-06 IF-013、CR-031）
  - 受け入れ基準: DD-10 TC166、TC167、TC168、TC169、TC102 が通る
- [x] [Frontend] AI チャット（M06）で、`/memo`・`/try`・`/neta` から始まる文を書き残しの API に送り、「残した」の行（O06）を出し、`/` でコマンドの候補（O05）を出す。`/memo` で対象が無いときと、文が無いときは送らずに MSG-054、MSG-055 を出す（FN-043、DD-01 M06、BD-03 SCR-006、Q-112〜Q-115、CR-031）
  - 受け入れ基準: DD-10 TC170 が通る; 幅 390 ピクセルと iPad の幅（1180 ピクセル）で撮った画面を本人が見て確かめる
- [ ] [人間] brain-harness の書き残しを書き足す処理を作り、本人が `sender-key issue brain-capture` で鍵を作って brain-harness に入れ、本番で `/memo`・`/try`・`/neta` が brain-harness のファイルに書き足されることを確かめる（IF-013、BD-11、CR-031）
  - 受け入れ基準: RD-15 AC42、AC43 を本番で確かめる
