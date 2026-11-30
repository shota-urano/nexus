---
status: draft
範囲: Books（sharpen が月に1回送る教材の候補の一覧の受け取り IF-017。FN-057）、Books の画面と選択（SCR-019。FN-058）、sharpen が選択を読む口（IF-018。FN-059）、ホームの Books の行（SCR-001）、Inbox と新着・未読の数から Books を外す（FN-017、FN-020）。CR-036
---

# 20. Books 仕様

**親**: [`00-overview.md`](./00-overview.md) ｜ **担当**: Backend、Frontend ｜ **範囲**: Books（sharpen が月に1回送る教材の候補の一覧の受け取り IF-017。FN-057）、Books の画面と選択（SCR-019。FN-058）、sharpen が選択を読む口（IF-018。FN-059）、ホームの Books の行（SCR-001）、Inbox と新着・未読の数から Books を外す（FN-017、FN-020）。CR-036

設計の正本は `docs/upstream/` の上流工程の書類である。この仕様書は、DD-11 実装単位一覧が書き出した実装への引き渡しで、設計の中身を書き写さず、書類と節で指す。CR-036（2026-11-30 RD-01 SH01 が承認）で足した。

## 1. 目的

sharpen が月に1回、Essence と English のテーマに合わせて理由つきで選んだ教材の候補を NEXUS で見て、本人が候補ごとに「読む」「要らない」を付け、sharpen がその選択を読んで書棚に反映できるようにする（REQ-051、REQ-052。Linear USL-329 の壁打ち、USL-333）。

## 2. 入出力

入力: sharpen の一覧（`BooksListPayload`）、本人の選択（`BookSelectionBody`）。出力: DD-04 の Books の5つの operation の応答、Books の画面、ホームの「Books {月}月 未定 {n}件」の行（Q-139 の答えの言葉）、Explore の Books の行。

## 3. 処理詳細

- DD-02 FN-057〜FN-059、FN-017（Books を入れない）、FN-020（`books`）、3章 P07（Books の渡す内容）、P08（Books の検索の本文）。
- 画面の見た目: BD-03 SCR-019、SCR-001（O15、A08）。撮った画像を本人が見て確かめる。

## 4. 設定値・確定値

- 一覧は月に1件。同じ月は置き換え、同じ候補の ID の選択は残し、新しい一覧に無い候補は消す（RD-03 R50）。
- まとまりは1〜4件、まとまりの候補は1〜40件、一覧の全体で60件まで。本文は 256 KiB まで（BD-06 IF-017 3.2）。
- 選択は read（読む）、skip（要らない）、undecided（未選択）。いつでも付け替えられ、未選択に戻せる（Q-140 の答え）。
- 入口はホームの1行だけ。一覧が1つ以上あればいつも出す（未選択が0件でも出す。Q-138、Q-139 の答え）。HUD と English・Essence の一覧には置かない。
- 画面の名前は「Books」、道は `/books` と `/books?list={内容ID}`（Q-137 の答え）。
- AI に質問と Explore の検索の対象にし、既読・保存・Inbox は使わない（Q-136 の答え）。
- 鍵は今の sharpen の鍵（IF-017、IF-018 を足した）。

## 5. インターフェース

DD-04 `listBooksMonths`、`getBooksList`、`setBookSelection`、`postBooksList`、`getBooksSelections` と、`getHome` の `books`（`docs/api/openapi.yaml`）。

## 6. エラー処理

MSG-003、MSG-019、MSG-032〜MSG-034、MSG-069〜MSG-071（BD-09 1.1）。DD-06 E01〜E05、E08、E16。

## 7. スコープ外

sharpen の側の作業（book-select を月に1回動かす仕組み、結果を IF-017 の形に変えて送る処理、IF-018 で選択を読んで書棚 `shelf/` に反映する処理）。

## 8. 関連仕様

- [`00-overview.md`](./00-overview.md)
- [`07-contents.md`](./07-contents.md)
- [`11-home.md`](./11-home.md)

## 9. 実装単位

- [x] [Backend] マイグレーション `0009-books.sql`（`books_list`、`books_candidate`、索引）、M22 の読み書き、M43 の Books（受け取りと置き換え、月の一覧、中身、選択、sharpen に返す選択、未選択の数、AI に渡す内容）、配信元 sharpen に IF-017、IF-018、入口の5つの operation、`getHome` の `books`、Inbox と新着・未読の数から種類 books を外すこと、検索の本文を作り、`docs/api/openapi.yaml` に足す（FN-057〜FN-059、FN-017、FN-018、FN-020、DD-01 M10・M11・M12・M14・M17・M19・M22・M43、DD-02、DD-03、DD-04、BD-06 IF-017・IF-018、CR-036、Q-135、Q-136、Q-140）
  - 受け入れ基準: DD-10 TC193、TC194、TC195、TC196、TC197、TC102 が通る
- [x] [Frontend] Books の画面（M44。`/books`。月の選択、テーマのまとまりごとの候補と理由、選択の3つのボタン、AI に質問）、ホームの「Books {月}月 未定 {n}件」の行、一覧の行の種類 Books を作る（FN-058、FN-020、DD-01 M01・M02・M05・M44、BD-03 SCR-019、SCR-001、Q-137、Q-138、Q-139、CR-036）
  - 受け入れ基準: DD-10 TC198、TC199 が通る; 幅 390 ピクセルと iPad の幅（1180 ピクセル）で撮った画面を本人が見て確かめる
- [x] [人間] sharpen の book-select を月に1回動かして IF-017 で送り、IF-018 で選択を読んで書棚に反映する処理を sharpen に作り、本番で Books を確かめる（IF-017、IF-018、BD-11、CR-036）（2026-12-01 本人が本番の画面で Books が出ていることを確かめた。2026-11-30 に sharpen が 2026-12 の候補 26件を IF-017 で初めて送り、HTTP 200 created:true）
  - 受け入れ基準: RD-15 AC51、AC52 を本番で確かめる
