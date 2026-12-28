# NEXUS システム全体仕様書（Overview）

**一次情報源**: `docs/upstream/`（要件定義 RD、基本設計 BD、詳細設計 DD、横断 X）。この索引は DD-11 実装単位一覧が書き出した。

## 1. プロダクト概要

NEXUS は、AI（brain-harness、sharpen）から届くニュースと英語の教材と調査の週報（CR-020）と本質の教材（CR-026）を、本人1人が iPad と Android で読み、探し、AI に質問する PWA である（RD-01）。本人の Mac mini で動き、Tailscale の中だけから使う（BD-01）。

## 2. システム全体像

```mermaid
flowchart LR
  PWA[画面 PWA<br/>06・07・08・09・10・11] -- HTTPS --> TS[Tailscale Serve<br/>13]
  TS --> WEB[Web サーバ<br/>03・05・07〜11]
  BH[brain-harness] -- IF-001 --> WEB
  SP[sharpen] -- IF-002・IF-003・IF-006 --> WEB
  BR[brain-harness の研究ループ] -- IF-005 送信のコマンド 05 --> WEB
  BC[brain-harness の書き残しの書き足し] -- IF-013 16・IF-014 17・IF-015 18 --> WEB
  KC[蔵の取り込み kura] -- IF-013 16・IF-015 18 --> WEB
  VW[vuln-watch] -- IF-015 18 --> WEB
  SPV[sharpen の study-set] -- IF-016 19 --> WEB
  SPB[sharpen の book-select] -- IF-017・IF-018 20 --> WEB
  SPT[sharpen の thinking-gym] -- IF-019・IF-020 21 --> WEB
  TB[vogue] -- IF-021 22 --> WEB
  WEB --> DB[(DB<br/>01・02)]
  RUN[AI Runner<br/>04・10] --> DB
  RUN --> CLI[claude -p<br/>04]
  JOB[定期ジョブ<br/>12] --> DB
  CMD[管理のコマンド<br/>03] --> DB
```

## 3. 詳細仕様書一覧（索引）

| # | ファイル名 | 範囲 | 担当 | 前提 |
|---|-----------|------|------|------|
| 01 | [`01-foundation.md`](./01-foundation.md) | リポジトリの足場、make verify、層の規則、共通層（M23）、DB の接続とマイグレーションの仕組み（M21） | Backend | - |
| 02 | [`02-data-model.md`](./02-data-model.md) | DD-03 の全てのテーブル、制約、索引を作るマイグレーション | Backend | 01 |
| 03 | [`03-auth-and-admin.md`](./03-auth-and-admin.md) | 端末の鍵と登録、配信元の鍵の用意、API の入口の土台（P01）、管理のコマンド（M30） | Backend | 02 |
| 04 | [`04-ai-runner.md`](./04-ai-runner.md) | AI の呼び出し（M26）、待ち行列（M20）、AI Runner（M24）、記事の関係の判定（FN-002）、状態を返す API | Backend | 03 |
| 05 | [`05-ingest.md`](./05-ingest.md) | ニュースと英語のセットの受け取り（IF-001、IF-002）、sharpen が読む API（IF-003）、配信元の鍵の入口（P02） | Backend | 03、04 |
| 06 | [`06-app-shell.md`](./06-app-shell.md) | 画面の道と共通の枠（M01）、PWA、CSP、共通部品（M07） | Frontend | 03 |
| 07 | [`07-contents.md`](./07-contents.md) | 既読と保存と開いた日時（FN-004 の一部、FN-005、FN-006）、Inbox、Explore、Library（FN-017〜FN-019） | Backend | 05、06 |
| 08 | [`08-news.md`](./08-news.md) | 記事の図（FN-003）と記事の案内（FN-004）の API と画面（SCR-002、SCR-003） | Frontend | 07 |
| 09 | [`09-english.md`](./09-english.md) | 教材の一覧と教材と完了（FN-008〜FN-012）の API と画面（SCR-004、SCR-005） | Frontend | 07 |
| 10 | [`10-chat.md`](./10-chat.md) | 会話の選択（FN-014）、質問と応答（FN-015）、送り直しと中止（FN-016）の API、AI Runner の質問の応答と会話の要約、画面（SCR-006） | Backend | 04、07 |
| 11 | [`11-home.md`](./11-home.md) | ホームの表示（FN-020）の API と画面（SCR-001）、端末の API のオリジンの確かめの通し | Frontend | 08、09、10 |
| 12 | [`12-batch.md`](./12-batch.md) | 定期ジョブの入口（M27）、BAT-001（FN-021）、BAT-002（FN-022） | Backend | 05 |
| 13 | [`13-release.md`](./13-release.md) | launchd と CLI の設定の雛形、運用の手順書、契約のテスト、総合テスト、受入テスト、配信元の改修 | Backend、（人間） | 11、12 |
| 14 | [`14-research.md`](./14-research.md) | 研究課題の一覧（FN-026）と週報（FN-027）の API と画面（SCR-010、SCR-011）、ホームの Research のセグメント（SCR-001）、道 `/research`（CR-023 で 06 から移した）。CR-020。道のり（段と方法の木）と NEW の確かめ（`markApproachSeen`）は CR-024 | Frontend | 05、07、10、11 |
| 15 | [`15-essence.md`](./15-essence.md) | 本質（sharpen の教養レーン）の受け取り（IF-002 の lane=liberal と4コマの画像）、sharpen が読む答え（IF-003）、採点の受け取り（IF-006）、Essence の一覧と学習の API と画面（SCR-012、SCR-013）、ホームの Essenceのセグメント（SCR-001）。CR-026 | Backend、Frontend | 05、07、10、11 |
| 16 | [`16-capture.md`](./16-capture.md) | チャットからの書き残し（`/memo`・`/kura`。前の名前の `/try`・`/neta` も受ける。FN-043）、brain-harness と蔵が読む口（IF-013。FN-044）、AI チャットの画面の書き残し（SCR-006）、記事を蔵に入れるアイコン（FN-072、FN-073、IF-024）。CR-031、CR-049、CR-050 | Backend、Frontend | 03、10 |
| 17 | [`17-memo-followup.md`](./17-memo-followup.md) | `/memo` の続き（概念の候補、言い直し、想起、投稿の下書き。FN-045〜FN-048）、brain-harness と受け渡す口（IF-014）、AI チャットの中のメモの続き（SCR-006）とホームの「メモの続き」（SCR-001）。CR-032 | Backend、Frontend | 07、16 |
| 18 | [`18-notice.md`](./18-notice.md) | 知らせ（送り元 vuln-watch と brain-capture の知らせを受け取る IF-015。FN-049）、知らせの一覧と中身（SCR-017。FN-050）、ホームの要対応の知らせの行（SCR-001）。CR-033 | Backend、Frontend | 07、11 |
| 19 | [`19-vocab.md`](./19-vocab.md) | 単語帳（覚える・復習・語を足す・直す・消す。FN-051〜FN-054）、sharpen の単語の補充と語の一覧（IF-016。FN-055）、台帳の取り込みと書き出し（FN-056）、単語帳の画面（SCR-018）と English の一覧の行とホームの数。CR-034 | Backend、Frontend | 07、09、11 |
| 20 | [`20-books.md`](./20-books.md) | Books（sharpen が月に1回送る教材の候補の一覧を受け取る IF-017。FN-057）、Books の画面と選択（SCR-019。FN-058）、sharpen が選択を読む口（IF-018。FN-059）、ホームの Books の行（SCR-001）、Inbox と新着・未読の数から Books を外す（FN-017、FN-020）。CR-036 | Backend、Frontend | 07、11 |
| 21 | [`21-thinking.md`](./21-thinking.md) | 思考トレ（sharpen のお題の受け取り IF-019。FN-060）、Thinking の画面と答えの確定（SCR-020。FN-061）、反論と評価の AI の実行（FN-062）、弱点1行（FN-063）、sharpen が記録を読む口（IF-020。FN-064）、ホームの HUD の Thinking とカード（SCR-001）。CR-038 | Backend、Frontend | 04、07、11 |
| 22 | [`22-designs.md`](./22-designs.md) | デザインのリンクを残す（FN-065）、一覧と削除（FN-066）、vogue への提供と解析済みの受信（IF-021。FN-067）、Designs の画面（SCR-021）と Library の行、Android の共有の受け口とブックマークレット。CR-043。vogue の解析結果の受信（IF-022。FN-068）と、テイスト別の並びとデザインの詳細（FN-069。SCR-022）。CR-044 | Backend、Frontend | 03、07 |

- 「前提」は、先に終わっている必要がある仕様書の番号である（DD-11 1章）。

## 4. 確定済みの初期値（横断・変更禁止）

| 値 | 決めた書類 |
|---|---|
| 本番のポート 48400、`127.0.0.1` だけで待ち受ける | DD-09 2.1 |
| AI の同時の実行は 2 つ、1 回 5 分、自動の送り直しは 1 回 | NFR-017 |
| 登録コードは 10 分、質問の文は 4,000 文字、検索の言葉は 200 文字 | Q-079 の答え |
| 要約は直近の 6 発言を除いて 20,000 文字を超えたら | Q-085 の答え |
| 記事の関係の判定に渡す案内は先頭 600 文字、合計 200,000 文字まで | Q-086 の答え |
| BAT-001 は毎日 3:00、BAT-002 は毎月 1日の 3:30 | BD-02 5.1（CR-012） |
| CLI の引数と設定 | DD-09 2.5（Q-082 の答え） |
| IF-005 は 256 KiB、方法の件数の上限は無い（CR-024）、欄ごとの上限（topicId 64 文字、見出し 200 文字、answerMd 4 KiB、howToMd 8 KiB、counterMd 2 KiB、unknownsMd と changesMd 8 KiB、出典の URL は1つの方法に 50 件・1件 2,048 文字。段の欄は steps 30 件、段の title 200 文字、stepChangesMd 4 KiB） | Q-088、Q-096、Q-098〜Q-100 の答え（CR-020、CR-024） |

## 5. スコープ外

- 依頼 10章の Phase 4（ADR-004）。
- 生成された HTML を隔離して表示する仕組み（ADR-001）。

## 6. 用語

`docs/upstream/x/X-03-glossary.md` による。
