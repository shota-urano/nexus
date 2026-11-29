---
status: draft
範囲: /memo の続き（概念の候補、言い直し、想起、投稿の下書き。FN-045〜FN-048）、brain-harness と受け渡す口（IF-014）、AI チャットの中のメモの続き（SCR-006）とホームの「メモの続き」（SCR-001）。CR-032
---

# 17. メモの続き 仕様

**親**: [`00-overview.md`](./00-overview.md) ｜ **担当**: Backend、Frontend ｜ **範囲**: /memo の続き（概念の候補、言い直し、想起、投稿の下書き。FN-045〜FN-048）、brain-harness と受け渡す口（IF-014）、AI チャットの中のメモの続き（SCR-006）とホームの「メモの続き」（SCR-001）。CR-032

設計の正本は `docs/upstream/` の上流工程の書類である。この仕様書は、DD-11 実装単位一覧が書き出した実装への引き渡しで、設計の中身を書き写さず、書類と節で指す。CR-032（2026-11-29 RD-01 SH01 が承認）で足した。

## 1. 目的

`/memo` の一言（CR-031）の続きを NEXUS で終えられるようにする（2026-11-29 本人決定「全て NEXUS で完結させたい。Mac から極力触らないでいいように」）。brain-harness が Mac で作った概念の候補を本人が見て自分の言葉で言い直し（REQ-044）、brain-harness がその文だけを概念に書き足して、想起と投稿の下書きを送り返す（REQ-045）。本人は NEXUS で読み、下書きをコピーする（REQ-046）。NEXUS は AI を動かさず、言い直しを AI に渡さず、言い換えない（NFR-016）。

## 2. 入出力

入力: 端末の言い直し（`PutRestatementBody`）、brain-harness の候補（`MemoCandidatesPayload`）と想起と下書き（`MemoRecallPayload`）と受け取り（`captureIds`）。出力: DD-04 `listConversationCaptures`、`putMemoRestatement`、`putMemoCandidates`、`putMemoRecall`、`listMemoRestatements`、`markMemoRestatementsTaken` の応答、AI チャットの `/memo` の「残した」の行の下のメモの続き、ホームの「メモの続き n件」。

## 3. 処理詳細

- DD-02 FN-045〜FN-048、FN-043（`/memo` のときメモの続きを作る）、FN-020（`memoFollowupCount`）、FN-022 手順 3.4（下書きを消す）。
- 状態は 候補待ち → 言い直し待ち → 想起・下書き待ち → 完了（BD-02 3章 ENT-024、DD-02 状態の実装）。
- 画面の見た目: BD-03 SCR-006（O06〜O11、I02、A10〜A14）、SCR-001（O12、A06）。撮った画像を本人が見て確かめる。
- 書き残しは出している会話に結びつけて残し、会話を開くたびに読む（閉じて開き直しても出る。Q-113 の答えの変更）。会話の発言にはしないので、AI に渡す直近の会話には入らない。

## 4. 設定値・確定値

- 候補は1〜3件、1件 300 文字まで。言い直しは改行なしで 1,000 文字まで。想起は3件まで、各欄 500 文字まで。下書きは 4,000 文字まで。候補と想起の本文は 64 KiB まで、受け取りの本文は 16 KiB まで。一度に渡す言い直しは100件まで。
- 会話の中に出す書き残しは、書いた順に200件まで。brain-harness を待つメモの続きがあるあいだ、画面は20秒ごとに読み直す。下書きの文は完了から30日で BAT-002 が消す。
- 配信元 brain-capture の鍵は IF-013 と IF-014 に使える。
- カードの置き場所は AI チャットの中（Q-117 の答え）。鍵は brain-capture をそのまま使う（Q-118）。下書きは完了から30日で文だけ消す（Q-119）。brain-harness が受け取る前は打ち直せ、後は変えない（Q-120）。候補が届く前は言い直せない（Q-121）。どれも 2026-11-29 に本人が画面と一緒に確定した。

## 5. インターフェース

DD-04 の上の6つの operation、`postCapture` の `conversationId`、`getHome` の `memoFollowupCount` と `memoFollowupConversationId`（`docs/api/openapi.yaml`）。エラーの `code` に `state_conflict` を足した。

## 6. エラー処理

MSG-019、MSG-032〜MSG-034、MSG-057〜MSG-059（BD-09 1.1）。DD-06 E01〜E06、E08、E16。

## 7. スコープ外

brain-harness の側の処理（`/memo` を拾って候補を作り送る、言い直しを読んで `~/.brain/概念.md` に本人の文だけを書き足し受け取りを返す、想起と下書きを作って送る。下書きは brain-harness に保存しない）。投稿（NEXUS は投稿しない）。

## 8. 関連仕様

- [`00-overview.md`](./00-overview.md)
- [`07-contents.md`](./07-contents.md)
- [`16-capture.md`](./16-capture.md)

## 9. 実装単位

- [x] [Backend] マイグレーション `0006-memo-followup.sql`（`capture.conversation_id`、`capture_conversation_ix`、`memo_followup`、`memo_followup_state_ix`、既存の `/memo` に候補待ちの行）、M22 の読み書き、M38 のメモの続き、M37 で `/memo` のときに作る、配信元 brain-capture に IF-014、入口の6つの operation、`getHome` の `memoFollowupCount` と `memoFollowupConversationId`、`postCapture` の残した会話、BAT-002 で下書きを消すことを作り、`docs/api/openapi.yaml` に足す（FN-043、FN-045〜FN-048、FN-020、FN-022、DD-01 M10・M11・M12・M22・M29・M37・M38、DD-02、DD-03、DD-04、BD-06 IF-014、CR-032、Q-117、Q-118、Q-119、Q-120、Q-121）
  - 受け入れ基準: DD-10 TC171、TC172、TC173、TC174、TC102 が通る
- [x] [Frontend] AI チャット（M06）で、会話の書き残しを発言と書いた日時の順に出し、`/memo` の「残した」の行の下にメモの続き（状態、候補、言い直しの欄と「残す」「今回は概念なし」「打ち直す」、想起と下書きと「コピー」）を出し、brain-harness を待つあいだは読み直す。書き残しに出している会話を添える。ホーム（M02）に「メモの続き n件」を出し、押すとその会話を開く（FN-045、FN-046、FN-043、FN-020、DD-01 M06・M02、BD-03 SCR-006、SCR-001、Q-117、Q-120、Q-121、CR-032）
  - 受け入れ基準: DD-10 TC175、TC176、TC170 が通る; 幅 390 ピクセルと iPad の幅（1180 ピクセル）で撮った画面を本人が見て確かめる
- [ ] [人間] brain-harness のメモの続きの処理（候補、概念に書き足す、想起と下書き）を作り、本番で `/memo` から完了まで NEXUS だけで進むことを確かめる（IF-014、BD-11、CR-032）
  - 受け入れ基準: RD-15 AC44、AC45、AC46 を本番で確かめる
