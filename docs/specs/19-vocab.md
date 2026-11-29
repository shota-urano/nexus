---
status: draft
範囲: 単語帳（覚える・復習・語を足す・直す・消す。FN-051〜FN-054）、sharpen の単語の補充と語の一覧（IF-016。FN-055）、台帳の取り込みと書き出し（FN-056）、単語帳の画面（SCR-018）と English の一覧の行とホームの数。CR-034
---

# 19. 単語帳 仕様

**親**: [`00-overview.md`](./00-overview.md) ｜ **担当**: Backend、Frontend ｜ **範囲**: 単語帳（覚える・復習・語を足す・直す・消す。FN-051〜FN-054）、sharpen の単語の補充と語の一覧（IF-016。FN-055）、台帳の取り込みと書き出し（FN-056）、単語帳の画面（SCR-018）と English の一覧の行とホームの数。CR-034

設計の正本は `docs/upstream/` の上流工程の書類である。この仕様書は、DD-11 実装単位一覧が書き出した実装への引き渡しで、設計の中身を書き写さず、書類と節で指す。CR-034（2026-11-29 RD-01 SH01 が承認）で足した。

## 1. 目的

sharpen の単語帳（`apps/vocab`、:48330）を、NEXUS の中の画面として作り直す（2026-11-29 本人決定「単語帳も NEXUS から開けるようにしたい。NEXUS の中の画面として（リンクではなく）」）。台帳の正本（sharpen `docs/英単語ログ.md`）を NEXUS の DB に移し（Q-126 の答え）、今の単語帳の機能と決まりを全部引き継ぐ（REQ-049）。sharpen は語の一覧を読み、未学習の語を足す（REQ-050）。

## 2. 入出力

入力: 本人の learned、答え、語（足す・直す）、sharpen の足す語（`VocabWordsPayload`）、切り替えの日の台帳の md。出力: DD-04 の単語帳の9つの operation の応答、単語帳の画面、English の一覧の先頭の行、ホームの English のカードの「復習 n語」、台帳と同じ9列の表（書き出し）。

## 3. 処理詳細

- DD-02 FN-051〜FN-056、FN-020（`vocabDueCount`）、3章 P01（DELETE のオリジンの確かめ）。
- 決まりは sharpen `docs/英語レーン.md`「語彙パート」と `apps/vocab/server.py`・`index.html` と同じ（RD-03 R44〜R49）。
- 画面の見た目: BD-03 SCR-018、SCR-004（O04、A04）、SCR-001（O14）。撮った画像を本人が見て確かめる。

## 4. 設定値・確定値

- 復習の間隔: 連続正解 0→1日、1→3、2→7、3→16、4→35、5以上は前回の間隔×2.2（暦日、切り上げ）。× は 0 で翌日、△ は据え置き。
- 判定: そろえて一致なら ○、編集距離2以下なら △、ほかは ×。本人が直せる。
- 語は100文字、意味は200文字、例は300文字、書いた英語は200文字まで。どの欄も改行と `|` を含めない。sharpen は1回に1〜50語、本文は 64 KiB まで。
- 鍵は今の sharpen の鍵（IF-016 を足した。Q-130 の答え）。
- 切り替えの日に 48330 を止めてから `vocab import` で取り込み、並行しない。戻すときは `vocab export`（Q-129 の答え）。
- 単語は AI に質問の対象にしない（Q-133 の答え）。答えは1回ずつ残す（Q-134 の答え）。

## 5. インターフェース

DD-04 `getVocabState`、`listVocabWords`、`addVocabWord`、`editVocabWord`、`deleteVocabWord`、`markVocabLearned`、`answerVocab`、`listVocabWordsForSender`、`addVocabWordsFromSender` と、`getHome` の `vocabDueCount`（`docs/api/openapi.yaml`）。エラーの `code` に `duplicate` を足した。管理のコマンド `vocab import <台帳の md>`、`vocab export`。

## 6. エラー処理

MSG-003、MSG-019、MSG-032〜MSG-034、MSG-062〜MSG-068（BD-09 1.1）。DD-06 E01〜E08、E16、E17。

## 7. スコープ外

sharpen の側の作業（study-set が NEXUS の語の一覧を読み、未学習の語を足す。deliver.sh と nexus.py のレッスンの先頭の「単語帳を開く」の行と 48330 の死活の確かめをやめる。`docs/英語レーン.md`、`docs/英単語ログ.md`、`AGENTS.md` を直す）。切り替えの日の 48330 の停止と取り込み（本人の作業）。

## 8. 関連仕様

- [`00-overview.md`](./00-overview.md)
- [`09-english.md`](./09-english.md)
- [`11-home.md`](./11-home.md)

## 9. 実装単位

- [x] [Backend] マイグレーション `0008-vocab.sql`（`vocab_word`、`vocab_answer`、索引）、M22 の読み書き、M41 の単語帳（覚えると復習、learned、答えと間隔、やり直し、足す・直す・消す、補充と一覧、取り込みと書き出し、復習の数）、配信元 sharpen に IF-016、入口の9つの operation、端末の API の DELETE のオリジンの確かめ、`getHome` の `vocabDueCount`、管理のコマンド `vocab import|export` を作り、`docs/api/openapi.yaml` に足す（FN-051〜FN-056、FN-020、DD-01 M10・M11・M12・M22・M30・M41、DD-02、DD-03、DD-04、BD-06 IF-016、CR-034、Q-126、Q-127、Q-129、Q-130、Q-133、Q-134）
  - 受け入れ基準: DD-10 TC182、TC183、TC184、TC185、TC186、TC102 が通る
- [x] [Frontend] 単語帳の画面（M42。`/english/vocab`。覚える、復習、全部の語、発音）、English の一覧の先頭の単語帳の行、ホームの English のカードの「復習 n語」を作る（FN-051〜FN-054、FN-020、DD-01 M01・M02・M42、BD-03 SCR-018、SCR-004、SCR-001、Q-128、Q-132、CR-034）
  - 受け入れ基準: DD-10 TC187、TC188、TC189、TC190 が通る; 幅 390 ピクセルと iPad の幅（1180 ピクセル）で撮った画面を本人が見て確かめる
- [ ] [人間] sharpen の study-set を NEXUS の口（IF-016）に替え、レッスンの先頭の単語帳の行をやめ、切り替えの日に 48330 を止めて `vocab import` で台帳を取り込み、本番で単語帳を確かめる（IF-016、BD-11、CR-034、Q-129、Q-131）
  - 受け入れ基準: RD-15 AC49、AC50 を本番で確かめる
