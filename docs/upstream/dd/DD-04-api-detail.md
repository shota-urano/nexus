---
id: DD-04
name: API 詳細設計書
phase: 詳細設計
version: 1.20
updated: 2026-12-28
---

# DD-04 API 詳細設計書（NEXUS）

- 読んだもの: BD-02 1.1、BD-03 1.1、BD-06 1.1、BD-07 1.1、BD-09 1.1、BD-10 1.2、RD-11 1.0（NFR-001、NFR-002）、X-02 1.3、DD-01 0.1、DD-03 0.1。X-06 で BD-08、BD-14、DD-07 を省いたので読まない。
- 配信元の API の形は、今の cerebellum の `docs/specs/03-api.md`（2章、3章、4章）と `24-inbox.md` を読んで合わせた（Q-039 の答え。2026-11-24）。読む教材の項目の名前は、sharpen の `drills/en/2026-11-10/read.json` を読んで合わせた（2026-11-24）。
- IF-004 の CLI の出来事の形は、Claude Code の公式の文書（https://code.claude.com/docs/en/headless 、https://code.claude.com/docs/en/agent-sdk/streaming-output 、https://code.claude.com/docs/en/agent-sdk/typescript 、https://code.claude.com/docs/en/tools-reference 。2026-11-24 に読んだ）から決めた（4.2）。
- 0.1: 初めて書いた（2026-11-24）。
- 0.2: X-05 RV16 の指摘で直した（2026-11-25）。`streamReply` に `reset` の出来事と、出来事の番号の形と、失敗の扱いを足した（RV16-01、RV16-10）。
- 1.0: 詳細設計の完了判定（X-05 PG03。2026-11-25 RD-01 SH01。進める）で承認した。
- 1.1: CR-015 で、`openapi.yaml` の `openRegistration`（`/register`）に 500 の応答を足した（2026-11-26 RD-01 SH01）。
- 1.2: X-04 CR-017（2026-11-26 RD-01 SH01 が承認）で、`openapi.yaml` の `Conversation` に `firstQuestionText` を足した（`listConversations` と `createConversation` の応答）。
- 1.3: X-04 CR-018（2026-11-27 RD-01 SH01 が承認）で、`createConversation` の画面の欄から SCR-002-A05 を外した。API は変えない。
- 1.4: X-04 CR-020（2026-11-27 RD-01 SH01 が承認）で、`postResearchReport`（IF-005）、`listResearchTopics`、`getResearchReport` を足し、`Home` に `research` を足した。IF-005 の各欄の上限は Q-096 の答え（2026-11-27）による。
- 1.5: X-04 CR-021（2026-11-27 RD-01 SH01 が承認）で、CR-020 の API の定義（`postResearchReport`、`listResearchTopics`、`getResearchReport` と、その schema、`Home` の `research`）を `openapi.yaml` から外し、それぞれを作る実装単位（仕様書 05、11、14）で足すことにした。この書類の CR-020 の表と決定は変えない。
- 1.6: X-04 CR-024（2026-11-28 RD-01 SH01 が承認）で、`markApproachSeen` を足した。`postResearchReport` の求め（`ResearchReportPayload`、`ApproachPayload`）に任意の `steps`、`stepChangesMd`、`no`、`step` を足し、方法の件数の上限を外す。`getResearchReport` の応答（`ResearchReportDetail`、`Approach`）に `steps`、`stepChangesMd`、`no`、`step`、`seen` を足す。`openapi.yaml` は CR-021 の決まりどおり、実装単位（仕様書 05、14）で直す。
- 1.7: X-04 CR-026（2026-11-29 RD-01 SH01 が承認）で、本質の operation（`listEssenceSets`、`getEssenceSet`、`putEssenceAnswer`、`getEssenceImage`、`putEssenceImage`、`putEssenceGrading`）を足し、`postEnglishSet`、`getEnglishSetForSender`、`getEnglishResult` に `lane=liberal`（本質）を、`getHome` に `essence` と MSG-052 を足した（`openapi.yaml`）。
- 1.8: X-04 CR-031（2026-11-29 RD-01 SH01 が承認）で、書き残しの operation（`postCapture`、`listCapturesForSender`、`markCapturesTaken`）を足した（`openapi.yaml`）。`postQuestion` は3つのコマンドで始まる文を 400 で断る。
- 1.9: X-04 CR-032（2026-11-29 RD-01 SH01 が承認）で、メモの続きの operation（`listConversationCaptures`、`putMemoRestatement`、`putMemoCandidates`、`putMemoRecall`、`listMemoRestatements`、`markMemoRestatementsTaken`）と、エラーの `code` の `state_conflict` を足した（`openapi.yaml`）。`getHome` に `memoFollowupCount` を足した。初めは Inbox の先頭に出す AI の案で書いたが、本人回答（2026-11-29）で AI チャットの中（`/memo` を送った会話）に変えた（Q-117 の答え）。一覧は `listConversationCaptures`（会話の書き残しとメモの続き）にし、`postCapture` に `conversationId` を、`getHome` に `memoFollowupConversationId` を足した。
- 1.10: X-04 CR-033（2026-11-29 RD-01 SH01 が承認）で、知らせの operation（`postNotices`、`listNotices`、`getNotice`）を足した（`openapi.yaml`）。`getHome` に `noticeAlertCount` を足した。
- 1.11: X-04 CR-034（2026-11-29 RD-01 SH01 が承認）で、単語帳の operation（`getVocabState`、`listVocabWords`、`addVocabWord`、`editVocabWord`、`deleteVocabWord`、`markVocabLearned`、`answerVocab`、`listVocabWordsForSender`、`addVocabWordsFromSender`）と、エラーの `code` の `duplicate` を足した（`openapi.yaml`）。`getHome` に `vocabDueCount` を足し、端末の API のオリジンの確かめに DELETE を足した。
- 1.12: X-04 CR-035（2026-11-30）で、`setRead` と `setSaved` の画面の欄に SCR-013-A08、A12 と SCR-017-A04、A05 を足した。API は変えていない。
- 1.13: X-04 CR-036（2026-11-30 RD-01 SH01 が承認）で、Books の operation（`listBooksMonths`、`getBooksList`、`setBookSelection`、`postBooksList`、`getBooksSelections`）を足した（`openapi.yaml`）。`getHome` に `books` を足した。
- 1.14: X-04 CR-037（2026-11-30 RD-01 SH01 が決定）で、`postNotices` を使える配信元に sharpen、se を足した。
- 1.16: X-04 CR-042（2026-12-03 本人の要望）で、`postEnglishSet`（`lane=liberal`）の `EssenceSetPayload` の問題に `phase` を、`getEssenceSet` の `EssenceSetDetail` の問題に `phase` を足した（`openapi.yaml`）。区切りの行が無いと 400 になる決まりは DD-02 FN-007 手順 7。
- 1.15: X-04 CR-038（2026-11-30 RD-01 SH01 が承認）で、思考トレの operation（`listThinking`、`getThinking`、`openThinking`、`putThinkingAnswer`、`putThinkingWeakness`、`retryThinkingRun`、`postThinkingTopic`、`getThinkingRecordForSender`）を足した（`openapi.yaml`）。`getHome` に `thinking` を足した。
- 1.17: X-04 CR-043（2026-12-11 RD-01 SH01 が決定。コーディネーター経由）で、デザインのリンクの operation（`listDesignLinks`、`postDesignLink`、`deleteDesignLink`、`listDesignLinksForSender`、`markDesignLinksAnalyzed`）を足した（`openapi.yaml`）。
- 1.18: X-04 CR-044（2026-12-12 RD-01 SH01 が決定。コーディネーター経由）で、デザインの解析結果の operation（`listDesignEntries`、`getDesignEntry`、`getDesignEntryScreenshot`、`putDesignEntry`）を足し、`DesignLink` に `entryId` を足した（`openapi.yaml`）。
- 1.19: X-04 CR-045（2026-12-12 RD-01 SH01 の要望。コーディネーター経由。Q-166、Q-167 は AI の案）で、パーツ図鑑の operation（`listDesignParts`、`getDesignPartImage`、`putDesignPart`）を足した（`openapi.yaml`）。
- 1.20: X-04 CR-050（2026-12-28 RD-01 SH01 の承諾。コーディネーター経由）で、記事を蔵に入れる operation（`getKuraKeep`、`putKuraKeep`、`addKuraKeepNote`、`listKuraKeepsForSender`、`markKuraKeepsTaken`）を足した（`openapi.yaml`）。
- 書いた AI: Claude（Opus 5.5）。人の承認の前の案である。

## 1. 正本の定義ファイル

| 項目 | 決まり |
|---|---|
| ファイルの場所 | `docs/api/openapi.yaml`。端末の API（`/api/app/`、`/register`）、配信元の API（`/api/inbox/`、`/api/learning/`）、状態の API（`/api/health`）を1つのファイルに書く。構成要素の間（Web サーバと AI Runner）は API で呼び合わず、DB の待ち行列で受け渡す（ADR-012）ので、AsyncAPI のファイルは作らない |
| 形式と版 | OpenAPI 3.1.0 |
| 形式の検査 | Redocly CLI の `lint` で、形式の誤りと参照の抜けを確かめる（ADR-021）。検証のコマンドに入れ、コミットの前と CI で動かす（コマンドの中身は DD-09） |
| 実装との一致の確かめ方 | M10（DD-01）の zod の形は、定義ファイルを見て手で書く。DD-10 の結合テストで、全ての operation の応答の本文を、定義ファイルの schema で Ajv を使って確かめる（ADR-021）。SSE（`streamReply`）と転送（`openRegistration`）は schema で表しきれないので、出来事の並びと `Location`・`Set-Cookie` を DD-10 の個別のテストで確かめる |
| 定義を足す時機（CR-021） | `openapi.yaml` には、実装した operation と schema だけを置く。DD-10 TC102 が全ての operation を実装と照らすので、実装より先に足すと main のテストが落ちるため（2026-11-27 に CR-020 で起きた）。設計で決めた API は、この書類の 2章と 5章の表に先に書き、`openapi.yaml` には、その API を作る実装単位で足す。CR-020 の3つの operation と schema の形は、コミット `1bf26ef` の `docs/api/openapi.yaml` に書いたものを正とする |

## 2. API の一覧

| operationId | メソッドとパス | 公開の範囲 | 標準のメソッドか | 起こりうるエラーの分類（DD-06） |
|---|---|---|---|---|
| `getHome` | GET `/api/app/home` | 端末に公開 | Get | E03、E08、E16 |
| `getGalaxy` | GET `/api/app/news/galaxy` | 端末に公開 | Get（1日分の図を1つのリソースとして読む） | E01、E03、E08、E16 |
| `getArticle` | GET `/api/app/news/articles/{contentId}` | 端末に公開 | Get | E03、E05、E08、E16 |
| `markOpened` | POST `/api/app/contents/{contentId}/opened` | 端末に公開 | 独自（開いた日時を一度だけ入れる。値を渡さない操作なので Update にしない） | E03、E04、E05、E08、E16 |
| `setRead` | PUT `/api/app/contents/{contentId}/read` | 端末に公開 | Update | E01、E03、E04、E05、E06、E08、E16 |
| `setSaved` | PUT `/api/app/contents/{contentId}/saved` | 端末に公開 | Update | E01、E03、E04、E05、E06、E08、E16 |
| `listEnglishSets` | GET `/api/app/english/sets` | 端末に公開 | List | E01、E03、E08、E16 |
| `getEnglishSet` | GET `/api/app/english/sets/{contentId}` | 端末に公開 | Get | E03、E05、E08、E16 |
| `putEnglishAnswer` | PUT `/api/app/english/sets/{contentId}/answer` | 端末に公開 | Update（答えを丸ごと置き換える） | E01、E03、E04、E05、E07、E08、E16 |
| `listInbox` | GET `/api/app/contents/inbox` | 端末に公開 | List | E01、E03、E08、E16 |
| `searchContents` | GET `/api/app/contents/search` | 端末に公開 | List（検索の言葉で絞る） | E01、E03、E08、E16 |
| `listSaved` | GET `/api/app/contents/saved` | 端末に公開 | List | E01、E03、E08、E16 |
| `listConversations` | GET `/api/app/conversations` | 端末に公開 | List | E01、E03、E08、E16 |
| `createConversation` | POST `/api/app/conversations` | 端末に公開 | Create | E01、E03、E04、E05、E08、E16 |
| `getConversation` | GET `/api/app/conversations/{conversationId}` | 端末に公開 | Get | E03、E05、E08、E16 |
| `postQuestion` | POST `/api/app/conversations/{conversationId}/questions` | 端末に公開 | 独自（本人の発言と AI の発言と AI の実行を一度に作り、応答は非同期で返す） | E01、E03、E04、E05、E06、E08、E16 |
| `streamReply` | GET `/api/app/messages/{messageId}/stream` | 端末に公開 | 独自（SSE で続きを流す。ADR-013） | E03、E05、E08、E16。応答の失敗は state の出来事で E09、E10、E11、E12、E13（MSG-012、MSG-013） |
| `retryReply` | POST `/api/app/messages/{messageId}/retry` | 端末に公開 | 独自（状態の遷移。BD-02 3章） | E03、E04、E05、E06、E08、E16 |
| `stopReply` | POST `/api/app/messages/{messageId}/stop` | 端末に公開 | 独自（同上） | E03、E04、E05、E06、E08、E16 |
| `dismissReply` | POST `/api/app/messages/{messageId}/dismiss` | 端末に公開 | 独自（同上） | E03、E04、E05、E06、E08、E16 |
| `openRegistration` | GET `/register` | 端末に公開（鍵の無い端末も開ける） | 独自（登録の URL。ブラウザで開くので GET にする） | E01、E03、E08、E16 |
| `getHealth` | GET `/api/health` | 鍵なしで公開（3.1。Tailscale Serve の口と 127.0.0.1） | Get | E08、E16 |
| `postNewsBatch` | POST `/api/inbox/batches` | 配信元に公開（Mac mini の中の 127.0.0.1） | Create（今の cerebellum の道） | E01、E02、E03、E08、E16 |
| `postEnglishSet` | POST `/api/learning/sets` | 配信元に公開（同上） | Create（同上。同じ日付は置き換える。`lane` が `liberal` なら本質のセット。CR-026） | E01、E02、E03、E08、E16 |
| `getEnglishSetForSender` | GET `/api/learning/sets/{date}?lane=en`（本質は `lane=liberal`。CR-026） | 配信元に公開（同上） | Get（同上） | E01、E03、E05、E08、E16 |
| `getEnglishResult` | GET `/api/learning/sets/{date}/result?lane=en`（本質は `lane=liberal`。CR-026） | 配信元に公開（同上） | Get（同上） | E01、E03、E05、E08、E16 |
| `postResearchReport` | POST `/api/research/reports` | 配信元に公開（同上。CR-020） | Create（同じ課題の同じ週は置き換える。NEXUS が決めた道で、cerebellum に元の形は無い） | E01、E02、E03、E08、E16 |
| `listResearchTopics` | GET `/api/app/research/topics` | 端末に公開（CR-020） | List（続きを持たない。課題は年に十数件） | E03、E08、E16 |
| `getResearchReport` | GET `/api/app/research/reports/{contentId}` | 端末に公開（CR-020） | Get（その週の週報と、同じ課題の週の一覧） | E03、E05、E08、E16 |
| `markApproachSeen` | POST `/api/app/research/reports/{contentId}/approaches/{no}/seen` | 端末に公開（CR-024） | 独自（方法を確かめた日時を一度だけ入れる。`markOpened` と同じ考え方） | E03、E04、E05、E08、E16 |
| `postCapture` | POST `/api/app/captures` | 端末に公開（CR-031） | Create（書き残しを1件作る。AI に渡さない） | E01、E03、E04、E05、E07、E08、E16 |
| `listCapturesForSender` | GET `/api/captures` | 配信元に公開（CR-031。使う連携 IF-013） | List（まだ渡していないものを古い順に100件まで。続きは受け取りを返した後に読む） | E03、E08、E16 |
| `markCapturesTaken` | POST `/api/captures/taken` | 配信元に公開（CR-031。使う連携 IF-013） | 独自（渡した日時を一度だけ入れる。何度送っても同じ） | E01、E02、E03、E08、E16 |
| `getKuraKeep` | GET `/api/app/contents/{contentId}/kura` | 端末に公開（CR-050） | Get（入れてあるかと一言） | E03、E04、E05、E08、E16 |
| `putKuraKeep` | PUT `/api/app/contents/{contentId}/kura` | 端末に公開（CR-050） | Update（入れる、取り消す。何度送っても同じ） | E01、E03、E04、E05、E08、E16 |
| `addKuraKeepNote` | POST `/api/app/contents/{contentId}/kura/notes` | 端末に公開（CR-050） | Create（一言を足す。同じ文は1回だけ） | E01、E03、E04、E05、E08、E16 |
| `listKuraKeepsForSender` | GET `/api/captures/keeps` | 配信元に公開（CR-050。使う連携 IF-024） | List（まだ渡していない変更を100件まで。渡した版を残す） | E03、E08、E16 |
| `markKuraKeepsTaken` | POST `/api/captures/keeps/taken` | 配信元に公開（CR-050。使う連携 IF-024） | 独自（受け取られた版を残す。何度送っても同じ） | E01、E02、E03、E08、E16 |
| `listConversationCaptures` | GET `/api/app/conversations/{conversationId}/captures` | 端末に公開（CR-032） | List（会話の書き残しとメモの続きを書いた順に200件まで。続きは持たない。Q-117 の答え） | E03、E05、E08、E16 |
| `putMemoRestatement` | PUT `/api/app/memo-followups/{captureId}/restatement` | 端末に公開（CR-032） | Update（言い直しか今回は概念なしを置き換える。受け取られた後は 409） | E01、E03、E04、E05、E06、E08、E16 |
| `putMemoCandidates` | PUT `/api/captures/{captureId}/candidates` | 配信元に公開（CR-032。使う連携 IF-014） | Update（候補を置き換える） | E01、E02、E03、E05、E06、E08、E16 |
| `putMemoRecall` | PUT `/api/captures/{captureId}/recall` | 配信元に公開（CR-032。使う連携 IF-014） | Update（想起と下書きを入れて完了にする） | E01、E02、E03、E05、E06、E08、E16 |
| `listMemoRestatements` | GET `/api/captures/restatements` | 配信元に公開（CR-032。使う連携 IF-014） | List（まだ渡していない言い直しを古い順に100件まで） | E03、E08、E16 |
| `markMemoRestatementsTaken` | POST `/api/captures/restatements/taken` | 配信元に公開（CR-032。使う連携 IF-014） | 独自（渡した日時を一度だけ入れる。何度送っても同じ） | E01、E02、E03、E08、E16 |
| `postNotices` | POST `/api/notices` | 配信元に公開（CR-033。使う連携 IF-015） | Create（同じ送り元の同じ slug は置き換える。1回に1〜100件） | E01、E02、E03、E08、E16 |
| `getVocabState` | GET `/api/app/vocab` | 端末に公開（CR-034） | Get（覚えると今日の復習の語） | E03、E08、E16 |
| `listVocabWords` | GET `/api/app/vocab/words` | 端末に公開（CR-034） | List（全部の語。続きは持たない） | E03、E08、E16 |
| `addVocabWord` | POST `/api/app/vocab/words` | 端末に公開（CR-034） | Create | E01、E03、E04、E07、E08、E16 |
| `editVocabWord` | PUT `/api/app/vocab/words/{wordId}` | 端末に公開（CR-034） | Update（語・意味・例） | E01、E03、E04、E05、E07、E08、E16 |
| `deleteVocabWord` | DELETE `/api/app/vocab/words/{wordId}` | 端末に公開（CR-034） | Delete（答えの記録も消える） | E03、E04、E05、E08、E16 |
| `markVocabLearned` | POST `/api/app/vocab/words/{wordId}/learned` | 端末に公開（CR-034） | 独自（未学習を学習中にする） | E03、E04、E05、E06、E08、E16 |
| `answerVocab` | POST `/api/app/vocab/words/{wordId}/answers` | 端末に公開（CR-034） | Create（答えを残し、予定を進める） | E01、E03、E04、E05、E06、E08、E16 |
| `listVocabWordsForSender` | GET `/api/vocab/words` | 配信元に公開（CR-034。使う連携 IF-016） | List（全部の語） | E03、E08、E16 |
| `addVocabWordsFromSender` | POST `/api/vocab/words` | 配信元に公開（CR-034。使う連携 IF-016） | Create（未学習の語を足す。同じ語は足さない） | E01、E02、E03、E08、E16 |
| `listBooksMonths` | GET `/api/app/books` | 端末に公開（CR-036） | List（月の新しい順に全部。続きは持たない） | E03、E08、E16 |
| `getBooksList` | GET `/api/app/books/{contentId}` | 端末に公開（CR-036） | Get（その月の一覧。テーマのまとまりごとの候補） | E03、E05、E08、E16 |
| `setBookSelection` | PUT `/api/app/books/{contentId}/candidates/{candidateId}/selection` | 端末に公開（CR-036） | Update（候補の選択を置き換える） | E01、E03、E04、E05、E08、E16 |
| `postBooksList` | POST `/api/books` | 配信元に公開（CR-036。使う連携 IF-017） | Create（同じ月は置き換える。同じ候補の ID の選択は残す） | E01、E02、E03、E08、E16 |
| `getBooksSelections` | GET `/api/books/{month}/selections` | 配信元に公開（CR-036。使う連携 IF-018） | Get（その月の候補ごとの選択） | E01、E03、E05、E08、E16 |
| `listThinking` | GET `/api/app/thinking` | 端末に公開（CR-038） | List（日付の新しい順に全部。今日と土日かを添える） | E03、E08、E16 |
| `getThinking` | GET `/api/app/thinking/{date}` | 端末に公開（CR-038） | Get（お題と記録と実行の状態。v1 の前は証拠パックを返さない） | E03、E05、E08、E16 |
| `openThinking` | POST `/api/app/thinking/{date}/opened` | 端末に公開（CR-038） | 独自（初めて開いた日時を残す） | E03、E04、E05、E08、E16 |
| `putThinkingAnswer` | PUT `/api/app/thinking/{date}/answers/{step}` | 端末に公開（CR-038。`step` は v1 か v2） | 独自（答えを固定し、反論か評価を待ちに入れる） | E01、E03、E04、E05、E06、E08、E16 |
| `putThinkingWeakness` | PUT `/api/app/thinking/{date}/weakness` | 端末に公開（CR-038） | 独自（弱点1行を確定して完了にする） | E01、E03、E04、E05、E06、E08、E16 |
| `retryThinkingRun` | POST `/api/app/thinking/{date}/retry` | 端末に公開（CR-038） | 独自（失敗した反論か評価を待ちに入れ直す） | E01、E03、E04、E05、E06、E08、E16 |
| `postThinkingTopic` | POST `/api/thinking/topics` | 配信元に公開（CR-038。使う連携 IF-019） | Create（同じ日付は v1 の確定の前だけ置き換える） | E01、E02、E03、E06、E08、E16 |
| `getThinkingRecordForSender` | GET `/api/thinking/records/{date}` | 配信元に公開（CR-038。使う連携 IF-020） | Get（お題と記録と進み具合） | E01、E03、E05、E08、E16 |
| `listDesignLinks` | GET `/api/app/designs` | 端末に公開（CR-043） | List（残した日時の新しい順に500件まで。続きは持たない） | E03、E08、E16 |
| `postDesignLink` | POST `/api/app/designs` | 端末に公開（CR-043） | Create（同じ URL は作らずに前の行を 200 で返す） | E01、E03、E04、E08、E16 |
| `deleteDesignLink` | DELETE `/api/app/designs/{designId}` | 端末に公開（CR-043） | Delete（無くても 204） | E03、E04、E05、E08、E16 |
| `listDesignLinksForSender` | GET `/api/designs` | 配信元に公開（CR-043。使う連携 IF-021） | List（まだ解析していないものを古い順に100件まで。続きは印を返した後に読む） | E03、E08、E16 |
| `markDesignLinksAnalyzed` | POST `/api/designs/analyzed` | 配信元に公開（CR-043。使う連携 IF-021） | 独自（解析した日時と結果を一度だけ入れる。何度送っても同じ） | E01、E02、E03、E08、E16 |
| `listDesignEntries` | GET `/api/app/designs/entries` | 端末に公開（CR-044） | List（受けた日時の新しい順に3,000件までと、テイストごとの数。続きは持たない） | E03、E08、E16 |
| `getDesignEntry` | GET `/api/app/designs/entries/{entryId}` | 端末に公開（CR-044） | Get | E03、E05、E08、E16 |
| `getDesignEntryScreenshot` | GET `/api/app/designs/entries/{entryId}/screenshot` | 端末に公開（CR-044） | Get（画像の中身を、保存した種類で返す） | E03、E05、E08、E16 |
| `putDesignEntry` | PUT `/api/designs/entries/{entryKey}` | 配信元に公開（CR-044。使う連携 IF-022） | 作るか置き換える（件の名前で1件。何度送っても1件） | E01、E02、E03、E05、E08、E16 |
| `listDesignParts` | GET `/api/app/designs/parts` | 端末に公開（CR-045） | List（並びの順に全部。続きは持たない） | E03、E08、E16 |
| `getDesignPartImage` | GET `/api/app/designs/parts/{partKey}/examples/{position}/image` | 端末に公開（CR-045） | Get（画像の中身を、保存した種類で返す） | E03、E05、E08、E16 |
| `putDesignPart` | PUT `/api/designs/parts/{partKey}` | 配信元に公開（CR-045。使う連携 IF-023） | 作るか置き換える（パーツの名前で1つ。実例は全部入れ替える） | E01、E02、E03、E08、E16 |
| `listNotices` | GET `/api/app/notices` | 端末に公開（CR-033） | List（最後に届いた日時の新しい順に100件まで。続きは持たない） | E03、E08、E16 |
| `getNotice` | GET `/api/app/notices/{contentId}` | 端末に公開（CR-033） | Get | E03、E05、E08、E16 |
| `listEssenceSets` | GET `/api/app/essence/sets` | 端末に公開（CR-026） | List | E01、E03、E08、E16 |
| `getEssenceSet` | GET `/api/app/essence/sets/{contentId}` | 端末に公開（CR-026） | Get（完了の前は問題の `answerMd` が null） | E03、E05、E08、E16 |
| `putEssenceAnswer` | PUT `/api/app/essence/sets/{contentId}/answer` | 端末に公開（CR-026） | Update（答えを丸ごと置き換える。返った採点は残す） | E01、E03、E04、E05、E08、E16 |
| `getEssenceImage` | GET `/api/app/essence/sets/{contentId}/image` | 端末に公開（CR-026） | Get（画像の中身を、受け取った種類で返す） | E03、E05、E08、E16 |
| `putEssenceImage` | PUT `/api/learning/sets/{date}/image?lane=liberal` | 配信元に公開（CR-026。使う連携 IF-002） | Update（日付の画像を置き換える。本文は画像の中身） | E01、E02、E03、E05、E08、E16 |
| `putEssenceGrading` | PUT `/api/learning/sets/{date}/grading` | 配信元に公開（CR-026。使う連携 IF-006） | Update（日付の採点を置き換える） | E01、E02、E03、E05、E08、E16 |

- 端末の API の道は `/api/app/` で始め、今の cerebellum の形に合わせた配信元の道（`/api/inbox/`、`/api/learning/`）と重ならないようにした。IF-005 の道（`/api/research/`）と IF-013 の道（`/api/captures`。CR-031）と IF-014 の道（`/api/captures/{captureId}/…`、`/api/captures/restatements`。CR-032）と IF-015 の道（`/api/notices`。CR-033）と IF-016 の道（`/api/vocab/words`。CR-034）と IF-017、IF-018 の道（`/api/books`、`/api/books/{month}/selections`。CR-036）と IF-019、IF-020 の道（`/api/thinking/topics`、`/api/thinking/records/{date}`。CR-038）と IF-021 の道（`/api/designs`、`/api/designs/analyzed`。CR-043）は NEXUS が新しく決めた配信元の道で、`/api/app/` と重ならない（CR-020）。
- 構成要素の間だけの API は無い（1章）。

## 3. 共通の決まり

### 3.1 認可の判定

ロールは本人1つで、ROLE の番号は振らない（X-06 で BD-08 を省いた）。判定するのは、どの鍵で呼べるかだけである。判定は M11 の handler の最初に M12 を呼んで行う（DD-01 4章）。

操作ごとのロール:

| operationId | 呼べるもの | 鍵が無い・通らないとき |
|---|---|---|
| `/api/app/` の全て | 端末の鍵（Cookie `nexus_device`）が ENT-011 の照合値と合う端末 | 401 `unauthorized`、MSG-020（DD-06 E03） |
| `openRegistration` | 鍵を求めない。登録コード（ENT-012）が有効な期限の前で、まだ使っていないこと | 303 で `/?notice=MSG-021` へ移す（端末の鍵を渡さない） |
| `postNewsBatch` | 配信元の鍵が brain-harness のもの（BD-07 4.2 配信元。IF-001） | 401 `unauthorized`、MSG-032 |
| `postEnglishSet`、`getEnglishSetForSender`、`getEnglishResult` | 配信元の鍵が sharpen のもの（IF-002、IF-003） | 401 `unauthorized`、MSG-032（DD-06 E03） |
| `postResearchReport` | 配信元の鍵が brain-research のもの（IF-005。Q-090 の答え。CR-020）。brain-harness と sharpen の鍵では通らない | 401 `unauthorized`、MSG-032（DD-06 E03） |
| `listCapturesForSender`、`markCapturesTaken`、`putMemoCandidates`、`putMemoRecall`、`listMemoRestatements`、`markMemoRestatementsTaken` | 配信元の鍵が brain-capture のもの（IF-013、IF-014。CR-031、CR-032。Q-118 の AI の案）。ほかの配信元の鍵では通らない | 401 `unauthorized`、MSG-032（DD-06 E03） |
| `postNotices` | 配信元の鍵が vuln-watch、brain-capture、sharpen、se のどれかのもの（IF-015。CR-033。Q-123 の AI の案。後の2つは CR-037）。ほかの配信元の鍵では通らない | 401 `unauthorized`、MSG-032（DD-06 E03） |
| `listVocabWordsForSender`、`addVocabWordsFromSender` | 配信元の鍵が sharpen のもの（IF-016。CR-034。Q-130 の答え）。ほかの配信元の鍵では通らない | 401 `unauthorized`、MSG-032（DD-06 E03） |
| `postBooksList`、`getBooksSelections` | 配信元の鍵が sharpen のもの（IF-017、IF-018。CR-036）。ほかの配信元の鍵では通らない | 401 `unauthorized`、MSG-032（DD-06 E03） |
| `postThinkingTopic`、`getThinkingRecordForSender` | 配信元の鍵が sharpen のもの（IF-019、IF-020。CR-038）。ほかの配信元の鍵では通らない | 401 `unauthorized`、MSG-032（DD-06 E03） |
| `listDesignLinksForSender`、`markDesignLinksAnalyzed` | 配信元の鍵が vogue のもの（IF-021。CR-043）。ほかの配信元の鍵では通らない | 401 `unauthorized`、MSG-032（DD-06 E03） |
| `putDesignEntry` | 配信元の鍵が vogue のもの（IF-022。CR-044）。ほかの配信元の鍵では通らない | 401 `unauthorized`、MSG-032（DD-06 E03） |
| `putDesignPart` | 配信元の鍵が vogue のもの（IF-023。CR-045）。ほかの配信元の鍵では通らない | 401 `unauthorized`、MSG-032（DD-06 E03） |
| `listKuraKeepsForSender`、`markKuraKeepsTaken` | 配信元の鍵が kura-capture のもの（IF-024。CR-050）。ほかの配信元の鍵では通らない | 401 `unauthorized`、MSG-032（DD-06 E03） |
| `getHealth` | 鍵を求めない（Q-084 の答え、BD-10 2章。CR-011）。返すのは待ちの数と処理中の数と一番古い待ちの日時だけにし、内容と鍵は返さない | - |

- 鍵が無い、正しくない、取り消した、その連携を使えない、を応答で分けない。どれも 401 と MSG-032（配信元）か MSG-020（端末）にする。どの鍵が生きているかを外から分からなくするためである（BD-06 4.2、BD-10 T02）。
- 端末の鍵の Cookie は `HttpOnly`、`Secure`、`SameSite=Strict`、`Path=/` にし、期限は端末のブラウザが許す最も長い値にして、鍵が通るたびに延ばす（BD-10 4章 セッション）。値は鍵そのもので、DB には照合値だけを置く（作り方は DD-02）。
- データを変える端末の API（POST、PUT、DELETE。DELETE は CR-034）は、`Origin` の欄が NEXUS のオリジン（DD-09 の設定）と同じときだけ受ける。違うか無いときは 403 `forbidden_origin` と MSG-019 を返し、何もしない（BD-10 T17）。
- データの範囲: 該当なし。利用者は本人1人で、範囲で絞らない（X-06 で BD-08、DD-07 を省いた）。

### 3.2 冪等性と再送

| operationId | 同じ要求を2回送ったときの結果 |
|---|---|
| `markOpened` | 冪等。開いた日時が入っていれば変えない |
| `markApproachSeen` | 冪等。確かめた日時が入っていれば変えない（最初の日時を残す。CR-024） |
| `setRead`、`setSaved` | 冪等（今と同じ値は DD-06 E06 として今の状態を返す）。同じ値にするだけ。2台から逆の値を続けて送ったら、後に届いた値が残る（BD-02 FN-005、BD-01 6章） |
| `putEnglishAnswer` | 冪等。答えを丸ごと置き換え、完了した日時を新しくする（BD-02 FN-012） |
| `createConversation` | 冪等でない。2回届くと会話が2つできる。画面が押してから結果が出るまで押せなくして防ぐ（BD-09 5章 誤操作の防止）。要求を見分ける欄は持たない（本人1人で、余分な会話ができても害が無いため） |
| `postQuestion` | 冪等でない。同じ会話に作成中の応答があるあいだは受けず、409 `reply_in_progress` と作成中の AI の発言を返す（BD-02 FN-015 同時に操作されたとき）。応答が完了した後に同じ文を送ると、新しい質問として受ける |
| `retryReply`、`stopReply`、`dismissReply` | 冪等（DD-06 E06）。事前条件（BD-02 FN-016）に合わないときは、何もせずに今の AI の発言を 200 で返す。2台から続けて送り直したら、先の1回だけを受ける |
| `postNewsBatch` | 記事は冪等。同じ対象日の同じ slug は置き換え、記事は増えない（NFR-015、RD-03 R01）。受け取りの記録（ENT-010）は送られるたびに1件増える（送られた事実の記録のため） |
| `postEnglishSet` | セットは冪等。同じ日付は置き換える（RD-03 R06）。受け取りの記録は1件増える |
| `postResearchReport` | 週報は冪等。同じ課題の同じ週は置き換え、既読と保存は残す（RD-03 R23。CR-020）。応答の `replaced` が真になる。受け取りの記録は1件増える。過去の週を送り直しても、研究課題の課題名と状態は最新の週のまま（DD-02 FN-025 手順 6.2） |
| `putMemoRestatement` | 冪等。同じ文で置き換える。brain-harness が受け取った後は 409 `state_conflict` と MSG-057（CR-032） |
| `putMemoCandidates` | 冪等。言い直しを打つ前なら置き換える。後なら 409 `state_conflict` と MSG-058（CR-032） |
| `putMemoRecall`、`markMemoRestatementsTaken` | `markMemoRestatementsTaken` は冪等（最初の日時を残す）。`putMemoRecall` は1回だけ受け、2回目は 409 `state_conflict` と MSG-058（CR-032） |
| `postNotices` | 知らせは冪等。同じ送り元の同じ slug は置き換え、既読と保存と最初に届いた日時は残す（RD-03 R39）。応答の `replaced` に数える（CR-033） |
| `markVocabLearned`、`answerVocab` | 冪等でない。2回目（ほかの端末で答え済み、二重の送信）は 409 `state_conflict` と MSG-063 で、データは変わらない。画面は読み直す（CR-034） |
| `addVocabWord`、`addVocabWordsFromSender` | 同じ語は増えない。端末は 409 `duplicate` と MSG-062、sharpen は `skipped` に返す（CR-034） |
| `deleteVocabWord` | 2回目は 404（CR-034） |
| `postBooksList` | 一覧は冪等。同じ月は置き換え、同じ候補の ID の選択は残す（RD-03 R50）。応答の `created` が偽になる（CR-036） |
| `setBookSelection` | 冪等。同じ選択をもう一度送っても選んだ日時は変わらない（CR-036） |
| `putThinkingAnswer`、`putThinkingWeakness`、`retryThinkingRun` | 冪等でない。2回目（ほかの端末で確定した、二重の送信）と段が違う求めは 409 `state_conflict` と MSG-076 で、データは変わらない。画面は読み直す（CR-038） |
| `postThinkingTopic` | v1 の確定の前は冪等（同じ日付は置き換え）。確定の後は 409 `state_conflict` と MSG-075（CR-038） |
| `openThinking` | 冪等。2回目は初めて開いた日時を変えない（CR-038） |
| `postDesignLink` | 同じ URL は増えない。2回目は 200 で前の行を返し `duplicate` が真（CR-043。RD-03 R61） |
| `deleteDesignLink` | 冪等。2回目も 204（CR-043） |
| `markDesignLinksAnalyzed` | 冪等。最初に入れた解析した日時と結果を変えない（CR-043） |
| `putDesignEntry` | 冪等。同じ件の名前は何度送っても1件で、最後に送った中身になる。1回目は 201、2回目からは 200（CR-044） |
| `putDesignPart` | 冪等。同じパーツの名前は何度送っても1つで、最後に送った中身になる。1回目は 201、2回目からは 200（CR-045） |
| `openRegistration` | 冪等でない。登録コードは1回だけ使え、2回目は MSG-021 になる（BD-02 FN-023） |

再送してよい応答:

- 端末の画面は、自動で送り直さない。500 と、つながらないときは、MSG-003、MSG-007、MSG-019 を出し、本人が押し直す（BD-09）。
- `streamReply` は、切れたら画面（M09）が `Last-Event-ID` を付けてつなぎ直す。Web サーバは最初の出来事の前に `retry: 3000`（3秒）を送る。応答の状態が作成中のあいだは、つなぎ直しを続ける。
- 配信元は、500 とつながらないときに、同じ内容を送り直してよい（記事とセットは置き換えになるため）。400、401、413 は、直さずに送り直しても同じ結果になる。配信元の今の作りでは、本人が動かし直す（Q-032 の答え）。

### 3.3 ページングとフィルタ

| 項目 | 決まり |
|---|---|
| ページング | 続きを表すトークン（`cursor`）。トークンは、並べる値と ID の組を base64url にした文字で、画面は中身を読まない。1ページの件数は既定 30、上限 50（`limit`）。30 は一覧の画面を2画面ほど埋める数で、NFR-001 の2秒に収まるかは DD-10 の性能の試験で確かめる（BD-09 5章 一覧の決まり） |
| データが変わったとき | トークンは並べる値と ID の後から読むので、後から届いた内容は次のページに混ざらない（一覧を開き直すと出る）。保存し直して保存した日時が変わった内容は、別の位置に移ることがある |
| フィルタと並び順（フィルタ） | `searchContents` の `q`（BD-02 FN-018、DD-03 3章の探し方）と、`listConversations` の `targetContentId`（省くと対象の無い会話）だけ。ほかに絞り込みと並べ替えの切り替えは受けない（BD-09 5章） |
| フィルタと並び順（並び順） | `listInbox`、`searchContents` は届いた日時の新しい順。`listSaved` は保存した日時の新しい順。`listEnglishSets` は対象日の新しい順。`listConversations` は最後に話した日時の新しい順。同じ値のときは ID の大きい順。`listResearchTopics` は最後に届いた日時の新しい順で、続きを持たない（課題は同時に1〜3個。CR-020）。`getResearchReport` の `weeks` は週の大きい順 |

### 3.4 エラー

エラーの形は、定義ファイルの `Error`（今の cerebellum の `{ "error": { "code", "message" } }` に `messageId` を足したもの）にする。`message` には MSG の文言を入れる。内部の分類は DD-06 で決める。

エラーとメッセージの対応:

| 状態の番号 | `code` | 起きるとき | 画面で出す MSG | 分類（DD-06） |
|---|---|---|---|---|
| 400 | `bad_request` | 入力の形が定義ファイルと違う | `postDesignLink` で URL の形が違うときは MSG-079（CR-043）。`putEnglishAnswer` で ○△× の無い問題か、セットに無い問題番号があるときは MSG-005。ほかは MSG-019（画面が形を守るので、ふだんは起きない） | E01、E07 |
| 401 | `unauthorized` | 3.1 の鍵が通らない | MSG-020（端末）。配信元には MSG-032 | E03 |
| 403 | `forbidden_origin` | 3.1 のオリジンが違う | MSG-019 | E04 |
| 404 | `not_found` | 指した内容、会話、発言が無い | `getResearchReport` と `markApproachSeen`（週報か、その番号の方法が無い。CR-024）は MSG-048（CR-020）。`getArticle` は MSG-002。`getEnglishSet`、`getConversation` は MSG-019。`listConversationCaptures` と `postCapture`（会話が無い。CR-032）、`getNotice`（知らせが無い。CR-033）、単語帳の語が無いとき（CR-034）、`getBooksList` と `setBookSelection`（一覧か候補が無い。CR-036）も MSG-019。配信元の `getBooksSelections` は MSG-070（CR-036）。`getThinking` などでお題が無いときは MSG-019、配信元の `getThinkingRecordForSender` は MSG-077（CR-038）。`getDesignEntry`、`getDesignEntryScreenshot` は MSG-019、配信元の `putDesignEntry` で本人のリンクが無いときは MSG-082（CR-044）。`createConversation` は 404 を返さず、対象の無い会話を作って MSG-011 を返す（BD-02 FN-014） | E05 |
| 409 | `reply_in_progress` | 3.2 の `postQuestion` | 画面は質問の文を入力の欄に残し、作成中の応答を見せる | E06 |
| 409 | `state_conflict` | メモの続きの段が違う（CR-032） | `putMemoRestatement` は MSG-057。配信元の `putMemoCandidates`、`putMemoRecall` は MSG-058 | E06 |
| 409 | `state_conflict` | 単語帳の語が今は記録できない（CR-034） | `markVocabLearned`、`answerVocab` は MSG-063。画面は読み直す | E06 |
| 409 | `duplicate` | 単語帳に同じ語がある（CR-034） | `addVocabWord`、`editVocabWord` は MSG-062（語） | E07 |
| 409 | `state_conflict` | 思考トレの段が違う（CR-038） | `putThinkingAnswer`、`putThinkingWeakness`、`retryThinkingRun` は MSG-076。配信元の `postThinkingTopic` は MSG-075 | E06 |
| 413 | `payload_too_large` | 配信元の送った全体が上限を超えた（BD-06 3.2） | MSG-034（配信元） | E02 |
| 500 | `internal` | 予期しない失敗 | `setRead`、`setSaved` は MSG-003。`postDesignLink`、`deleteDesignLink` は MSG-003（CR-043）。`putEnglishAnswer` は MSG-007。`postQuestion` は MSG-019。読むだけの操作は MSG-019。`postNewsBatch` は MSG-045。`postResearchReport` は MSG-046（CR-020）。`postNotices` は MSG-061（CR-033）。`setBookSelection` は MSG-003（操作「記録」）、`postBooksList` は MSG-071（CR-036） | E08、E16 |

- 配信元への 400 は MSG-033（差し込む値は外れた項目の名前）、404 は MSG-035 か MSG-036 にする（BD-06 IF-003）。IF-014 の 404 は MSG-059（CR-032）。
- `postNewsBatch` で一部の記事だけ形が正しくないときは、200 で返し、`rejected` に slug と MSG-033 の文言を入れる（BD-06 IF-001）。全体の形か鍵か大きさが正しくないときは、何も残さず 400、401、413 を返す。
- 内部のエラーの中身は応答に入れず、ログにだけ出す（BD-10 4章 エラー）。

### 3.5 長く時間がかかる操作

非同期にする操作:

| 操作 | 受け付けで返すもの | 結果の受け取り方 |
|---|---|---|
| `postQuestion` | 202 と、本人の発言と、作成中の AI の発言（NFR-002 の処理中の印） | `streamReply` を AI の発言の ID でつなぎ、`delta` と `state` の出来事で受ける。つなげないときは `getConversation` で読む |
| `retryReply` | 作成中に戻った AI の発言 | 同上 |
| `postNewsBatch` の記事の関係の判定 | 受け取った件数だけを返し、判定の結果は返さない | 画面が `getGalaxy` と `getArticle` で読む（ADR-011、ADR-012） |

- `streamReply` の出来事: `delta`（`id` は `<実行ID>.<書き足した後の本文の長さ>`。長さは UTF-16 の単位で数える。`data` は `{"text": 続きの文}`）、`reset`（自動の送り直しか本人の送り直しで本文を作り直したとき。画面は表示している本文を空にし、続く `delta` で作り直す。RV16-01）、`state`（`data` は応答の状態と、出す MSG）。つないだとき、`Last-Event-ID` の実行が今の実行と違えば `reset` を送ってから位置 0 から送り、同じなら位置より後の本文を最初に1つの `delta` で送る。応答の状態が完了、失敗、中止になったら、`state` を送って閉じる。15秒ごとに空のコメント行を送り、途中の仕組みに切られないようにする。DB を読む間隔は DD-02 で決める。
- `streamReply` の失敗: 送り始める前の失敗（DB が使えないなど）は 500 で返す。送り始めた後の失敗では、出来事を送らずに接続を閉じ、画面は 3 秒後に `Last-Event-ID` を付けてつなぎ直す（DD-06 E08。RV16-10）。

### 3.6 版と互換性

| 項目 | 決まり |
|---|---|
| 版の付け方 | 道に版を付けない。配信元は本人のものだけで（BD-06 4.2）、端末の画面は同じ Web サーバが配るので、API と画面は同じ版で入れ替わる。配信元の API で項目を足すときは、NEXUS が先に「あってもなくてもよい」として受け、配信元が後から送る順にする（BD-06 4.2）。service worker が古い画面を持ち続けないようにする作りは DD-09 で決める |
| 項目の振る舞い | 必須は schema の `required`、決まった値は `const`、選べる値は `enum` で表す。求めと応答の形を別の schema に分けたので、`readOnly` と `writeOnly` は使わない。求めの形は `additionalProperties: false` にし、知らない項目を断る。ただし配信元の求め（`NewsBatch`、`EnglishSetPayload`）は、今の配信元が送る項目（cerebellum の `options`、`refPath` など）を断らないよう、知らない項目を読み捨てる |

## 4. 操作ごとの補足

### 4.1 副作用と性能の目標

| operationId | 副作用（変えるテーブル。DD-03） | 性能の目標 |
|---|---|---|
| `getHome` | なし | NFR-001（画面を開いてから内容が出るまで2秒以内。Web サーバの応答は、その中で 0.5 秒以内を目安にする） |
| `getGalaxy`、`getArticle` | なし（DD-06 E05、E08） | NFR-001（同上） |
| `markOpened` | `content_state`（無ければ作り、`opened_at` が空なら入れる） | - |
| `setRead` | `content_state`（`is_read`、`read_at`） | - |
| `setSaved` | `content_state`（`is_saved`、`saved_at`） | - |
| `listEnglishSets`、`getEnglishSet` | なし（DD-06 E05、E08） | NFR-001 |
| `putEnglishAnswer` | `english_answer`（置き換え）、`content_state`（既読にする） | - |
| `listInbox`、`searchContents`、`listSaved` | なし（DD-06 E08） | NFR-001 |
| `listConversations`、`getConversation` | なし（DD-06 E05、E08） | NFR-001 |
| `createConversation` | `conversation` | - |
| `postQuestion` | `message`（本人の発言と作成中の AI の発言）、`ai_run`（待ち）、`conversation`（`last_spoken_at`） | NFR-002（処理中の印を1秒以内。202 を返すまでを 0.5 秒以内の目安にする） |
| `streamReply` | なし | NFR-002（応答の最初の文字を10秒以内。AI の CLI の時間を含む） |
| `retryReply` | `message`（本文を空にして作成中に戻す）、`ai_run`（新しい実行を待ちに入れる） | - |
| `stopReply` | `ai_run`（`stop_requested` を真にする。待ちなら中止にする）、`message`（待ちの実行を中止にしたときは中止にする） | - |
| `dismissReply` | `message`（中止にする） | - |
| `openRegistration` | `device`（作る）、`registration_code`（消す） | - |
| `getHealth` | なし | - |
| `postNewsBatch` | `delivery`（1件作る）、`content`、`article`、`search_index`（作るか置き換える）、`ai_run`（1件以上残したら記事の関係の判定を待ちに入れる） | - |
| `postEnglishSet` | `delivery`、`content`、`english_set`、`search_index` | - |
| `getEnglishSetForSender`、`getEnglishResult` | なし（DD-06 E05、E08） | - |
| `postResearchReport` | `delivery`（1件作る）、`research_topic`（作るか、最新の週なら変える）、`content`、`research_report`、`search_index`（作るか置き換える）。AI の実行は作らない（CR-020） | - |
| `listResearchTopics`、`getResearchReport` | なし（DD-06 E05、E08。CR-020） | NFR-001 |
| `markApproachSeen` | `research_approach_seen`（無ければ1行作る。CR-024） | NFR-001 |
| `listBooksMonths`、`getBooksList` | なし（DD-06 E05、E08。CR-036） | NFR-001 |
| `setBookSelection` | `books_candidate`（`selection`、`selected_at`。CR-036） | NFR-001 |
| `postBooksList` | `content`、`books_list`（作るか、届いた日時を変える）、`books_candidate`（作る、置き換える、送られなかった候補を消す）、`search_index`（置き換える）。受け取りの記録と AI の実行は作らない（CR-036） | - |
| `getBooksSelections` | なし（CR-036） | - |
| `listThinking`、`getThinking` | なし（CR-038） | NFR-001 |
| `openThinking` | `thinking_record`（無ければ作る。CR-038） | NFR-001 |
| `putThinkingAnswer` | `thinking_record`（答えと確信度と日時）、`ai_run`（反論か評価を待ちに入れる。CR-038） | NFR-002（処理中の印を1秒以内） |
| `putThinkingWeakness` | `thinking_record`（弱点1行と完了した日時。CR-038） | NFR-001 |
| `retryThinkingRun` | `thinking_record`（途中の文を空にする）、`ai_run`（待ちに入れる。CR-038） | - |
| `postThinkingTopic` | `thinking_topic`（作るか置き換える。CR-038） | - |
| `getThinkingRecordForSender` | なし（CR-038） | - |
| `listDesignLinks` | なし（CR-043） | NFR-001 |
| `postDesignLink` | `design_link`（無ければ1行作る。CR-043） | NFR-001 |
| `deleteDesignLink` | `design_link`（1行消す。CR-043）、`design_entry`（そのリンクの解析結果を消す。CR-044） | NFR-001 |
| `listDesignLinksForSender` | なし（CR-043） | - |
| `markDesignLinksAnalyzed` | `design_link`（`analyzed_at`、`detected_kind`、`result_note`。CR-043） | - |
| `listDesignEntries` | なし（CR-044） | NFR-001 |
| `getDesignEntry` | なし（CR-044） | NFR-001 |
| `getDesignEntryScreenshot` | なし（CR-044） | NFR-001 |
| `putDesignEntry` | `design_entry`（作るか置き換える）、`design_link`（本人のリンクの分は `analyzed_at`、`detected_kind`、`result_note`。CR-044） | - |
| `listDesignParts` | なし（CR-045） | NFR-001 |
| `getDesignPartImage` | なし（CR-045） | NFR-001 |
| `putDesignPart` | `design_part`（作るか置き換える）、`design_part_example`（そのパーツの行を全部入れ替える。CR-045） | - |
| `getKuraKeep` | なし（CR-050） | NFR-001 |
| `putKuraKeep` | `kura_keep`（CR-050） | - |
| `addKuraKeepNote` | `kura_keep`、`kura_keep_note`（CR-050） | - |
| `listKuraKeepsForSender` | `kura_keep`（`handed_revision`。CR-050） | - |
| `markKuraKeepsTaken` | `kura_keep`（`taken_revision`。CR-050） | - |

- 端末の鍵が通るたびに `device` の `last_used_at` を変える。この更新は全ての `/api/app/` の操作に共通で、表の各行には書かない（BD-02 1章）。
- 監査ログは残さない（Q-059 の答え）。AI の実行と受け取りの記録は表の `ai_run` と `delivery` に残す（NFR-020）。

### 4.2 IF-004 の CLI の出来事

IF-004 は HTTP の API ではないが、BD-06 3.2 で「出来事の項目の名前は DD-04 で実装の前の公式の文書から決める」とした。CLI の引数と設定（使えるツール、読む場所、読ませないファイル、許可の扱い）は DD-09 で決める（X-04 Q-082 の答え）。

| 項目 | 決まり |
|---|---|
| 出力の形 | `--output-format stream-json`、`--verbose`、`--include-partial-messages` を付け、標準出力の1行を1つの JSON の出来事として読む（headless の頁、streaming-output の頁）。`--include-partial-messages` が無いと文の続きが少しずつ出ない（streaming-output の頁） |
| 渡す内容 | 標準入力に文字で書く（`--input-format text`。headless の頁）。標準入力の上限は 10 MB で、超えると CLI が失敗で終わる。渡す内容の組み立てと大きさの抑え方は DD-02 |
| 応答の文の続き | `type` が `stream_event` で、`event.type` が `content_block_delta`、`event.delta.type` が `text_delta` の出来事の `event.delta.text` を、AI の発言の本文に書き足す（質問の応答、会話の要約） |
| ツールを使った出来事 | `type` が `stream_event` で、`event.type` が `content_block_start`、`event.content_block.type` が `tool_use` の出来事の `event.content_block.name` で数える。`WebSearch` はウェブの検索の回数、`WebFetch` はページの読み取りの回数、`Read`、`Glob`、`Grep` はフォルダの読み取りの回数に足す（ENT-009。ツールの名前は tools-reference の頁） |
| 終わりの出来事 | `type` が `result` の出来事。`subtype` が `success` で `is_error` が偽なら完了。記事の関係の判定は `result` の文を JSON として読み、BD-06 3.2 の記事の関係の一覧の形（DD-02 で JSON の形を決める）でなければ失敗（応答の形が正しくない）にする。`subtype` が `success` 以外か `is_error` が真なら失敗にし、`errors` の文を失敗の理由の元にする（認証の情報を入れない。NFR-019） |
| AI を動かす仕組みが使えない | `type` が `assistant` の出来事の `error` が `authentication_failed`、`oauth_org_not_allowed`、`account_on_hold`、`billing_error`、`rate_limit` のどれか、または CLI が起動できないときは、失敗の理由を「AI を動かす仕組みが使えない」にし、自動で送り直さない（BD-06 IF-004）。ほかの `error`（`overloaded`、`server_error` など）は、時間の上限と同じ扱いで1回だけ自動で送り直す |
| 終了の状態 | 終了コード 0 で `result` の出来事があれば、`result` で決める。0 でないか `result` が無ければ失敗（途中で止まった）にする。AI Runner が止めたとき（5分を超えた、本人が止めた）は、AI Runner の側で失敗か中止に決め、CLI の終了コードを見ない |
| ほかの出来事 | `system`（`init`、`api_retry` など）と `user` と、上に無い `stream_event` は読み捨てる。`system` の `api_retry` はログに出す |

- `result` の `subtype`、`is_error`、`errors` の名前は Agent SDK の TypeScript の文書（`SDKResultMessage`）から取った。CLI の出力で同じ名前かは文書で確かめられなかったので、DD-10 で、本番の CLI の出力を1回分記録して、この表の名前で読めることを確かめるテストを置く。CLI の版が変わって名前が変わったときは、このテストが落ちて気付ける。
- `assistant` の `error` の値も同じ文書（`SDKAssistantMessage`）から取った。

## 5. 上流との対応

| operationId | IF・FN・SCR アクション | 呼べるロール | 主な ENT |
|---|---|---|---|
| `getHome` | FN-020、SCR-001-A01 | 本人（端末の鍵） | ENT-001、ENT-002、ENT-003、ENT-004、ENT-005、ENT-006、ENT-008、ENT-009、ENT-010（週報の未読は ENT-001 と ENT-006 で数える） |
| `getGalaxy` | FN-003、SCR-002-A01、SCR-002-A02、SCR-002-A03 | 本人 | ENT-001、ENT-002、ENT-004、ENT-006 |
| `getArticle` | FN-004、SCR-002-A04、SCR-003-A01、SCR-003-A06、SCR-001-A04 | 本人 | ENT-001、ENT-002、ENT-004、ENT-006 |
| `markOpened` | FN-004、FN-009、FN-027、FN-032、SCR-003-A01、SCR-005-A01、SCR-011-A01、SCR-013-A01 | 本人 | ENT-006 |
| `setRead` | FN-005、SCR-003-A02、SCR-003-A03、SCR-005-A12、SCR-011-A04、SCR-011-A05、SCR-013-A12、SCR-017-A04 | 本人 | ENT-006 |
| `setSaved` | FN-006、SCR-003-A04、SCR-005-A08、SCR-011-A06、SCR-013-A08、SCR-017-A05 | 本人 | ENT-006 |
| `listEnglishSets` | FN-008、SCR-004-A01、SCR-004-A03 | 本人 | ENT-001、ENT-003、ENT-005、ENT-006 |
| `getEnglishSet` | FN-009、SCR-004-A02、SCR-005-A01、SCR-005-A11 | 本人 | ENT-001、ENT-003、ENT-005、ENT-006 |
| `putEnglishAnswer` | FN-012、SCR-005-A07 | 本人 | ENT-005、ENT-006 |
| `listInbox` | FN-017、SCR-007-A01、SCR-007-A03 | 本人 | ENT-001、ENT-006 |
| `searchContents` | FN-018、SCR-008-A01、SCR-008-A02、SCR-008-A04 | 本人 | ENT-001、ENT-002、ENT-003 |
| `listSaved` | FN-019、SCR-009-A01、SCR-009-A03 | 本人 | ENT-001、ENT-006 |
| `listConversations` | FN-014、SCR-006-A01 | 本人 | ENT-007 |
| `createConversation` | FN-014、SCR-006-A03、SCR-001-A05、SCR-003-A05、SCR-005-A09、SCR-011-A07、SCR-013-A09 | 本人 | ENT-001、ENT-007 |
| `getConversation` | FN-014、SCR-006-A02 | 本人 | ENT-007、ENT-008 |
| `postQuestion` | FN-015、SCR-006-A04 | 本人 | ENT-007、ENT-008、ENT-009 |
| `streamReply` | FN-015、FN-016、SCR-006-A04、SCR-006-A05 | 本人 | ENT-008 |
| `retryReply` | FN-016、SCR-006-A05 | 本人 | ENT-008、ENT-009 |
| `stopReply` | FN-016、SCR-006-A06 | 本人 | ENT-008、ENT-009 |
| `dismissReply` | FN-016、SCR-006-A07 | 本人 | ENT-008 |
| `openRegistration` | FN-023 | 本人（登録コード） | ENT-011、ENT-012 |
| `getHealth` | BD-01 6章 監視、BD-11 OP04 | 鍵なし（CR-011） | ENT-009 |
| `postNewsBatch` | IF-001、FN-001 | 配信元 brain-harness | ENT-001、ENT-002、ENT-009、ENT-010、ENT-013 |
| `postEnglishSet` | IF-002、FN-007 | 配信元 sharpen | ENT-001、ENT-003、ENT-010、ENT-013 |
| `getEnglishSetForSender` | IF-003、FN-013 | 配信元 sharpen | ENT-001、ENT-003、ENT-013 |
| `getEnglishResult` | IF-003、FN-013 | 配信元 sharpen | ENT-005、ENT-013 |
| `postResearchReport` | IF-005、FN-025 | 配信元 brain-research | ENT-001、ENT-010、ENT-013、ENT-014、ENT-015 |
| `listResearchTopics` | FN-026、SCR-010-A01 | 本人 | ENT-001、ENT-006、ENT-014、ENT-015 |
| `getResearchReport` | FN-027、SCR-010-A02、SCR-011-A01、SCR-011-A03、SCR-007-A02、SCR-008-A03、SCR-009-A02 | 本人 | ENT-001、ENT-006、ENT-014、ENT-015 |
| `markApproachSeen` | FN-027、SCR-011-A02（CR-024） | 本人 | ENT-006、ENT-015 |
| `postCapture` | FN-043、SCR-006-A09 | 本人 | ENT-001、ENT-023 |
| `listCapturesForSender` | IF-013、FN-044 | 配信元 brain-capture | ENT-013、ENT-023 |
| `markCapturesTaken` | IF-013、FN-044 | 配信元 brain-capture | ENT-013、ENT-023 |
| `getKuraKeep` | FN-072、SCR-003-O08、SCR-011-A09（CR-050） | 本人 | ENT-001、ENT-036、ENT-037 |
| `putKuraKeep` | FN-072、SCR-003-A09、A11、SCR-011-A09（CR-050） | 本人 | ENT-001、ENT-036 |
| `addKuraKeepNote` | FN-072、SCR-003-A10、SCR-011-A09（CR-050） | 本人 | ENT-001、ENT-036、ENT-037 |
| `listKuraKeepsForSender` | IF-024、FN-073（CR-050） | 配信元 kura-capture | ENT-013、ENT-036、ENT-037 |
| `markKuraKeepsTaken` | IF-024、FN-073（CR-050） | 配信元 kura-capture | ENT-013、ENT-036 |
| `listConversationCaptures` | FN-045、SCR-006-A10 | 本人 | ENT-007、ENT-023、ENT-024 |
| `putMemoRestatement` | FN-046、SCR-006-A11、SCR-006-A12 | 本人 | ENT-024 |
| `putMemoCandidates` | IF-014、FN-047 | 配信元 brain-capture | ENT-013、ENT-024 |
| `putMemoRecall` | IF-014、FN-047 | 配信元 brain-capture | ENT-013、ENT-024 |
| `listMemoRestatements` | IF-014、FN-048 | 配信元 brain-capture | ENT-013、ENT-023、ENT-024 |
| `markMemoRestatementsTaken` | IF-014、FN-048 | 配信元 brain-capture | ENT-013、ENT-024 |
| `postNotices` | IF-015、FN-049 | 配信元 vuln-watch、brain-capture、sharpen、se | ENT-001、ENT-013、ENT-025 |
| `listNotices` | FN-050、SCR-017-A01 | 本人 | ENT-001、ENT-006、ENT-025 |
| `getNotice` | FN-050、SCR-017-A03、SCR-007-A02、SCR-008-A03、SCR-009-A02 | 本人 | ENT-001、ENT-006、ENT-025 |
| `getVocabState` | FN-051、SCR-018-A01、SCR-004-A04 | 本人 | ENT-026、ENT-027 |
| `listVocabWords` | FN-054、SCR-018-O06 | 本人 | ENT-026 |
| `addVocabWord` | FN-054、SCR-018-A07 | 本人 | ENT-026 |
| `editVocabWord` | FN-054、SCR-018-A08 | 本人 | ENT-026 |
| `deleteVocabWord` | FN-054、SCR-018-A09 | 本人 | ENT-026、ENT-027 |
| `markVocabLearned` | FN-052、SCR-018-A02 | 本人 | ENT-026、ENT-027 |
| `answerVocab` | FN-053、SCR-018-A05 | 本人 | ENT-026、ENT-027 |
| `listVocabWordsForSender` | IF-016、FN-055 | 配信元 sharpen | ENT-013、ENT-026 |
| `addVocabWordsFromSender` | IF-016、FN-055 | 配信元 sharpen | ENT-013、ENT-026 |
| `listBooksMonths` | FN-058、SCR-019-A01 | 本人 | ENT-028、ENT-029 |
| `getBooksList` | FN-058、SCR-019-A01、SCR-019-A02、SCR-008-A03 | 本人 | ENT-001、ENT-006、ENT-028、ENT-029 |
| `setBookSelection` | FN-058、SCR-019-A04 | 本人 | ENT-029 |
| `postBooksList` | IF-017、FN-057 | 配信元 sharpen | ENT-001、ENT-013、ENT-028、ENT-029 |
| `getBooksSelections` | IF-018、FN-059 | 配信元 sharpen | ENT-013、ENT-028、ENT-029 |
| `listThinking` | FN-061、SCR-020-A01 | 本人 | ENT-030、ENT-031 |
| `getThinking` | FN-061、SCR-020-A01、SCR-020-A02 | 本人 | ENT-030、ENT-031、ENT-009 |
| `openThinking` | FN-061、SCR-020-A02 | 本人 | ENT-031 |
| `putThinkingAnswer` | FN-061、FN-062、SCR-020-A03、SCR-020-A04 | 本人 | ENT-031、ENT-009 |
| `putThinkingWeakness` | FN-063、SCR-020-A05 | 本人 | ENT-031 |
| `retryThinkingRun` | FN-062、SCR-020-A06 | 本人 | ENT-031、ENT-009 |
| `postThinkingTopic` | IF-019、FN-060 | 配信元 sharpen | ENT-013、ENT-030 |
| `getThinkingRecordForSender` | IF-020、FN-064 | 配信元 sharpen | ENT-013、ENT-030、ENT-031 |
| `listDesignLinks` | FN-066、SCR-021-A01 | 本人 | ENT-032 |
| `postDesignLink` | FN-065、SCR-021-A02 | 本人 | ENT-032 |
| `deleteDesignLink` | FN-066、SCR-021-A03 | 本人 | ENT-032 |
| `listDesignLinksForSender` | IF-021、FN-067 | 配信元 vogue | ENT-013、ENT-032 |
| `markDesignLinksAnalyzed` | IF-021、FN-067 | 配信元 vogue | ENT-013、ENT-032 |
| `listDesignEntries` | FN-069、SCR-021-A06 | 本人 | ENT-033 |
| `getDesignEntry` | FN-069、SCR-022-A01 | 本人 | ENT-033、ENT-032 |
| `getDesignEntryScreenshot` | FN-069、SCR-021-O09、SCR-022-O01 | 本人 | ENT-033 |
| `putDesignEntry` | IF-022、FN-068 | 配信元 vogue | ENT-013、ENT-032、ENT-033 |
| `listEssenceSets` | FN-031、SCR-012-A01、SCR-012-A03 | 本人 | ENT-001、ENT-006、ENT-016、ENT-017 |
| `getEssenceSet` | FN-032、SCR-012-A02、SCR-013-A01、SCR-007-A02、SCR-008-A03、SCR-009-A02 | 本人 | ENT-001、ENT-006、ENT-016、ENT-017 |
| `putEssenceAnswer` | FN-033、SCR-013-A07 | 本人 | ENT-006、ENT-016、ENT-017 |
| `getEssenceImage` | FN-032、SCR-013-A01 | 本人 | ENT-016 |
| `putEssenceImage` | IF-002 3.3、FN-030 | 配信元 sharpen | ENT-001、ENT-013、ENT-016 |
| `putEssenceGrading` | IF-006、FN-029 | 配信元 sharpen | ENT-001、ENT-013、ENT-016、ENT-017 |

- BD-06 の API の連携 IF-001〜IF-003、IF-005、IF-006、IF-013 は、全てこの表にある。IF-004 は API でないので 4.2 に書いた。
- BD-03 のデータを変えるアクション（SCR-003-A01〜A04、SCR-005-A01、A07、A08、A12、SCR-006-A03〜A07、SCR-011-A01、A04〜A07）は、全てこの表にある。SCR-011-A02 と A08 は画面の中の動きとブラウザで開くだけである（CR-020）。SCR-005-A04〜A06、A10、A11 は答えと採点を画面の中に預けるだけで、API を呼ばない（BD-02 FN-010、FN-011。A11 は `getEnglishSet` の前の答えを初めの値にする）。SCR-001-A02、A03、SCR-003-A07、SCR-005-A02、A03 は画面の中の動きか遷移だけである。
- `getHealth` は BD-01 6章 監視の「状態を返す API」で、FN に対応しない。
- BD-02 の FN-002、FN-021、FN-022、FN-024、FN-028 は API を持たない（AI Runner、定期ジョブ、管理のコマンド、送信のコマンド。DD-01。FN-028 は IF-005 を呼ぶ側）。FN-010、FN-011 は画面の中だけで動く。

## 6. 未決事項

この書類で起こした未決事項は全て決まった（Q-084。答えは X-04）。
