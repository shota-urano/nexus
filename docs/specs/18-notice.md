---
status: draft
範囲: 知らせ（送り元 vuln-watch と brain-capture と、CR-037 で足した sharpen、se、dev-run の知らせを受け取る IF-015。FN-049）、知らせの一覧と中身（SCR-017。FN-050）、ホームの要対応の知らせの行（SCR-001）。CR-033
---

# 18. 知らせ 仕様

**親**: [`00-overview.md`](./00-overview.md) ｜ **担当**: Backend、Frontend ｜ **範囲**: 知らせ（送り元 vuln-watch と brain-capture と、CR-037 で足した sharpen、se、dev-run の知らせを受け取る IF-015。FN-049）、知らせの一覧と中身（SCR-017。FN-050）、ホームの要対応の知らせの行（SCR-001）。CR-033

設計の正本は `docs/upstream/` の上流工程の書類である。この仕様書は、DD-11 実装単位一覧が書き出した実装への引き渡しで、設計の中身を書き写さず、書類と節で指す。CR-033（2026-11-29 RD-01 SH01 が承認）で足した。

## 1. 目的

送り元が今 cerebellum の汎用口に送っている知らせを、NEXUS で受け取って見られるようにする（REQ-047、REQ-048）。今回の送り元は vuln-watch（脆弱性の知らせと、自身の取得の失敗）と brain-capture（brain-harness の書き残しの取り込みの失敗）の2つ（本人決定 2026-11-29「失敗の知らせ先は NEXUS。cerebellum は廃止予定」）。受け口は送り元ごとの鍵で受ける汎用の口にし、今後ほかの知らせも移せる形にする。

## 2. 入出力

入力: 送り元の知らせの並び（`NoticeBatch`）。出力: DD-04 `postNotices`、`listNotices`、`getNotice` の応答、知らせの画面（一覧と中身）、ホームの「要対応の知らせ n件」の行、Inbox・Explore・Library の行。

## 3. 処理詳細

- DD-02 FN-049、FN-050、FN-020（`noticeAlertCount`）、3章 P07（知らせの渡す内容）、P08（検索の本文）。
- 知らせは内容（ENT-001）の種類 notice にし、既読、保存、検索、AI に質問は共通の仕組みを使う。受け取りの記録（ENT-010）は作らない。
- 画面の見た目: BD-03 SCR-017、SCR-001（O13、A07）。撮った画像を本人が見て確かめる。

## 4. 設定値・確定値

- 1回に1〜100件。slug と見出しは200文字まで（改行なし）、本文は100,000文字まで、本文の全体は 1 MiB まで。項目の名前（slug、kind、title、bodyMd）と重さ（alert、read）は cerebellum の汎用口に合わせる。知らない項目は読み捨てる。
- 脆弱性の知らせには任意の危険度 `severity`（critical、high、medium、low。画面は 緊急・高・中・小で、緊急と高は目立つ色）を付けられる。本文は送り元が「## 対象」「## 危険度」「## どのような脆弱性か」「## 直さないと起こりうること」の見出しで書くことを勧め（BD-06 IF-015 3.2）、NEXUS は Markdown のまま出す（本人の要望 2026-11-29）。
- 同じ送り元の同じ slug は置き換え、既読と保存と最初に届いた日時を残す。一覧は100件まで。
- 配信元 vuln-watch の鍵は IF-015 だけ。brain-capture の鍵は IF-013、IF-014、IF-015。
- CR-037（2026-11-30 本人決定。cerebellum を止めるため）: sharpen の今の鍵で IF-015 も使える（学習セットの失敗）。新しい配信元 se（/se が質問で止まったとき）と dev-run（夜勤の朝の報告と失敗）は IF-015 だけ。送り元の名前はsharpen、se、dev-run（識別子と同じ英語の字）（2026-11-30 本人の答え）。
- 一覧は専用の画面で HUD に置かない（Q-122）、vuln-watch は新しい鍵で brain-capture は今の鍵（Q-123）、消さずに残す（Q-124）、送り元の失敗は要対応と同じ扱い（Q-125）。どれも 2026-11-29 に本人が画面と一緒に確定した。

## 5. インターフェース

DD-04 `postNotices`、`listNotices`、`getNotice` と、`getHome` の `noticeAlertCount`（`docs/api/openapi.yaml`）。

## 6. エラー処理

MSG-019、MSG-032〜MSG-034、MSG-060、MSG-061（BD-09 1.1）。DD-06 E01〜E03、E05、E08、E16。

## 7. スコープ外

送り元の側の作業（vuln-watch の送り先を NEXUS にする、brain-harness の `bin/nexus-capture.py` の失敗の知らせを NEXUS に送る、cerebellum への送信をやめる）。鍵の発行（本人の作業）。cerebellum に送っているほかの知らせの移し替え。

## 8. 関連仕様

- [`00-overview.md`](./00-overview.md)
- [`07-contents.md`](./07-contents.md)
- [`11-home.md`](./11-home.md)

## 9. 実装単位

- [x] [Backend] マイグレーション `0007-notice.sql`（`sender_key` に vuln-watch、`notice`、`notice_level_ix`）、配信元 vuln-watch（IF-015 だけ）と brain-capture の IF-015、M22 の読み書き、M39 の知らせ（受け取る、一覧、中身、要対応の数）、M14 に知らせの渡す内容、入口 `postNotices`・`listNotices`・`getNotice`、`getHome` の `noticeAlertCount` を作り、`docs/api/openapi.yaml` に足す（FN-049、FN-050、FN-020、DD-01 M10・M11・M12・M14・M22・M39、DD-02、DD-03、DD-04、BD-06 IF-015、CR-033、Q-123、Q-124、Q-125）
  - 受け入れ基準: DD-10 TC177、TC178、TC179、TC102 が通る
- [x] [Frontend] 知らせの画面（M40。一覧 `/notices` と中身 `/notices/{contentId}`）、ホームの要対応の知らせの行（M02）、一覧の行の種類「知らせ」（M05）を作る（FN-050、FN-020、DD-01 M01・M02・M05・M40、BD-03 SCR-017、SCR-001、Q-122、CR-033）
  - 受け入れ基準: DD-10 TC180、TC181 が通る; 幅 390 ピクセルと iPad の幅（1180 ピクセル）で撮った画面を本人が見て確かめる
- [ ] [人間] vuln-watch の送り先を NEXUS にし、brain-harness の書き残しの取り込みの失敗の知らせを NEXUS に送るようにし、本人が `sender-key issue vuln-watch` で鍵を作って vuln-watch に入れ、本番で知らせが届くことを確かめる（IF-015、BD-11、CR-033）
  - 受け入れ基準: RD-15 AC47、AC48 を本番で確かめる
- [x] [Backend] マイグレーション `0010-notice-senders.sql`（`sender_key` に se、dev-run、`notice` の送り元に sharpen、se、dev-run）、配信元 se と dev-run（IF-015 だけ）と sharpen の IF-015、M10 の知らせの送り元、M39 と入口 `postNotices` の送り元を足す（FN-049、DD-01 M10・M12・M39、DD-02 FN-049、DD-03、DD-04、BD-06 IF-015、CR-037）
  - 受け入れ基準: DD-10 TC200、TC102 が通る
- [x] [Frontend] 知らせの一覧と中身（M40）の送り元の名前にsharpen、se、dev-run（識別子と同じ英語の字）を足す（FN-050、DD-01 M40、BD-03 SCR-017-O02、CR-037）
  - 受け入れ基準: DD-10 TC201 が通る
- [ ] [人間] 本人が `sender-key issue se` と `sender-key issue dev-run` で鍵を作って software-engineer ハーネスと kit の設定に入れ、sharpen、/se、dev-run から本番で知らせが届くことを確かめてから、cerebellum への送信をやめる（IF-015、BD-11、CR-037）
  - 受け入れ基準: RD-15 AC47、AC48 を本番で確かめる
