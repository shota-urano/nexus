---
id: DD-03
name: DB 物理設計書
phase: 詳細設計
version: 1.16
updated: 2026-12-28
---

# DD-03 DB 物理設計書（NEXUS）

- 読んだもの: BD-07 1.1、BD-01 1.2、BD-02 1.1（FN-001、FN-002、FN-018、5章）、BD-06 1.1（3.2）、BD-10 1.1（4章）、X-02 1.3、X-03 1.1、X-04 1.1（CR-010 まで）、X-07 1.2、DD-01 0.1。X-06 で BD-12 と BD-14 を省いたので読まない。
- node:sqlite で使える機能と、検索の索引の大きさは、この Mac mini の Node.js 26.12.1（SQLite 3.54.1）で確かめた（2026-11-24。ADR-020、4章）。
- 0.1: 初めて書いた（2026-11-24）。
- 0.2: X-05 RV16 の指摘で直した（2026-11-25）。`content.kind` の値の検査制約を外し（RV16-05）、多重起動の印の `job_lock` を足した（RV16-03）。
- 1.0: 詳細設計の完了判定（X-05 PG03。2026-11-25 RD-01 SH01。進める）で承認した。
- 1.1: X-04 CR-020（2026-11-27 RD-01 SH01 が承認）で、`research_topic`（ENT-014）と `research_report`（ENT-015）と索引を足し、`delivery` と `sender_key` の `sender` の検査制約に `brain-research` を足した。外部キーの検査を止めて当てるマイグレーションの決まりと、`0002-research-report.sql` の中身を5章に足した（Q-088、Q-090、Q-096 の答え）。
- 1.2: X-04 CR-024（2026-11-28 RD-01 SH01 が承認）で、`research_report` の方法の件数の検査制約を外して `steps_json` と `step_changes_md` を足し、ENT-006 の確かめた方法の `research_approach_seen` を足した。マイグレーション `0003-research-roadmap.sql` を足した（Q-098〜Q-101 の答え）。
- 1.3: X-04 CR-026（2026-11-29 RD-01 SH01 が承認）で、`essence_set`（ENT-016。4コマの画像の列を含む）と `essence_answer`（ENT-017。返った採点の列を含む）と索引 `content_essence_date_uq` を足した。マイグレーション `0004-essence.sql` を足した。
- 1.4: X-04 CR-031（2026-11-29 RD-01 SH01 が承認）で、`capture`（ENT-023）と索引 `capture_pending_ix` を足し、`sender_key` の検査制約に brain-capture を足した。マイグレーション `0005-capture.sql` を足した。
- 1.5: X-04 CR-032（2026-11-29 RD-01 SH01 が承認）で、`memo_followup`（ENT-024）と索引 `memo_followup_state_ix` を足した。マイグレーション `0006-memo-followup.sql` を足した（既存の `/memo` の書き残しに候補待ちの行を作る）。`capture` に `conversation_id`（残した会話）と索引 `capture_conversation_ix` を足した（会話の中に出すため。Q-117 の答え、Q-113 の答えの変更）。
- 1.6: X-04 CR-033（2026-11-29 RD-01 SH01 が承認）で、`notice`（ENT-025）と索引 `notice_level_ix` を足し、`sender_key` の検査制約に vuln-watch を足した。マイグレーション `0007-notice.sql` を足した。
- 1.7: X-04 CR-034（2026-11-29 RD-01 SH01 が承認）で、`vocab_word`（ENT-026）と `vocab_answer`（ENT-027）と索引 `vocab_word_due_ix`、`vocab_answer_day_ix` を足した。マイグレーション `0008-vocab.sql` を足した。台帳の取り込みは管理のコマンドでする。
- 1.8: X-04 CR-036（2026-11-30 RD-01 SH01 が承認）で、`books_list`（ENT-028）と `books_candidate`（ENT-029）と索引 `books_candidate_order_ix` を足した。マイグレーション `0009-books.sql` を足した。
- 1.9: X-04 CR-037（2026-11-30 RD-01 SH01 が決定）で、`notice.sender` と `sender_key.sender` の検査制約に値を足し、マイグレーション `0010-notice-senders.sql` を足した。
- 1.10: X-04 CR-038（2026-11-30 RD-01 SH01 が承認）で、`thinking_topic`（ENT-030）と `thinking_record`（ENT-031）を足し、`ai_run` に目的 adversary・judge と `thinking_date` を足した。マイグレーション `0011-thinking.sql` を足した。
- 1.11: `books_candidate_order_ix` の用途から FN-059 の並びを外した。FN-059 は BD-06 IF-018 に合わせて送られた順（`position` の順）に返す（2026-12-01。DD-02 1.13 と同じ直し。CR は立てない）。
- 1.12: X-04 CR-043（2026-12-11 RD-01 SH01 が決定。コーディネーター経由）で、`design_link`（ENT-032）と、`sender_key` の配信元に `vogue` を足した。マイグレーション `0012-design-link.sql` を足した。
- 1.13: X-04 CR-044（2026-12-12 RD-01 SH01 が決定。コーディネーター経由）で、`design_entry`（ENT-033）と、マイグレーション `0013-design-entry.sql` を足した。
- 1.14: X-04 CR-045（2026-12-12 RD-01 SH01 の要望。コーディネーター経由。Q-166、Q-167 は AI の案）で、`design_part`（ENT-034）と `design_part_example`（ENT-035）と、マイグレーション `0014-design-part.sql` を足した。
- 1.15: X-04 CR-049（2026-12-25 RD-01 SH01 の依頼。コーディネーター経由）で、`capture.kind` の検査制約に `kura` を、`sender_key` と `notice` の `sender` の検査制約に `kura-capture` を足し、マイグレーション `0016-capture-kura.sql` を足した。
- 1.16: X-04 CR-050（2026-12-28 RD-01 SH01 の承諾。コーディネーター経由）で、`kura_keep`（ENT-036）と `kura_keep_note`（ENT-037）と、マイグレーション `0017-kura-keep.sql` を足した。
- 書いた AI: Claude（Opus 5.5）。人の承認の前の案である。

## 1. 物理設計の前提

| 項目 | 決まり |
|---|---|
| データベースの製品と版 | SQLite（ADR-007）。Node.js に入っている `node:sqlite` から使う（ADR-020）。SQLite の版は Node.js の版で決まり、Node.js の版は DD-09 で決める。この書類は、FTS5 の trigram、部分の索引、式の索引、STRICT の表、`json_valid` が使える版を前提にする（2026-11-24 に SQLite 3.54.1 で確かめた） |
| 物理名の付け方 | X-07 2章（CR-010 で直した）。テーブル名とカラム名は snake_case の単数形にする。テーブル名は X-03 のエンティティの英語名を使う。カラム名は 2.2 の「対応する属性」の表を正とする。主キーの通し番号は `<テーブル名>_id`、日時は `_at`、日付は `_date`、真偽は `is_` で始める。Markdown の文は `_md`、JSON の構造は `_json` で終える |
| 共通のカラム | 置かない。全てのエンティティは BD-07 で自分の日時の属性（届いた日時、作った日時など）を持ち、利用者は本人1人で作った人を分ける必要が無く（BD-08 を省いた）、操作の記録も残さない（Q-059 の答え）ためである |
| 文字コードと照合順序 | UTF-8（BD-01 6章）。比較と並べ替えは SQLite の既定（BINARY）にする。大文字と小文字、全角と半角を区別しない検索（FN-018。Q-081 の答え）は、3章の検索の索引で行う |
| 型の決まり | 全てのテーブルを STRICT にし、型は INTEGER と TEXT だけを使う。通し番号の主キーは `INTEGER PRIMARY KEY AUTOINCREMENT` にし、消した番号を使い回さない（BD-07 4.1 通し番号） |
| 日付の検査 | TEXT の `YYYY-MM-DD`（日本時間の日付）。検査制約で `GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'` に合うものだけを入れる |
| 日時の検査 | TEXT の `YYYY-MM-DDTHH:MM:SS.sss+09:00`（日本時間で、時差を付ける。BD-01 6章）。全ての日時を同じ時差で書くので、文字の順で並べると時刻の順になる。検査制約で、この形の GLOB に合うものだけを入れる |
| 真偽の検査 | INTEGER の 0（偽）か 1（真）。検査制約で 0 と 1 のほかを入れない |
| JSON の検査 | 構造の属性（問題、読む教材、答え、質問の対象）は TEXT の JSON にし、検査制約で `json_valid` が真のものだけを入れる。中の項目の形は、入れる前に業務層が zod で確かめる（ADR-019、DD-01 M15・M16） |
| 外部キー | 接続のたびに外部キーの検査を有効にする（DD-01 M21）。削除と更新の動きは、全て拒否にする（2.2 の制約の列）。消してよい順は業務層が守る（2.3） |

## 2. テーブル定義

### 2.1 テーブル概要

| テーブル名 | 対応するエンティティ | 論理と違う形にした理由 | 件数と増え方 |
|---|---|---|---|
| `content` | ENT-001 内容 | なし | BD-07 2章 ENT-001 |
| `article` | ENT-002 記事 | なし | BD-07 2章 ENT-002 |
| `english_set` | ENT-003 英語のセット | なし | BD-07 2章 ENT-003 |
| `article_relation` | ENT-004 記事の関係 | なし | BD-07 2章 ENT-004 |
| `english_answer` | ENT-005 英語の答え | なし | BD-07 2章 ENT-005 |
| `content_state` | ENT-006 内容の状態 | なし | BD-07 2章 ENT-006 |
| `conversation` | ENT-007 会話 | なし | BD-07 2章 ENT-007 |
| `message` | ENT-008 発言 | なし | BD-07 2章 ENT-008 |
| `ai_run` | ENT-009 AI の実行 | なし | BD-07 2章 ENT-009 |
| `delivery` | ENT-010 受け取りの記録 | なし | BD-07 2章 ENT-010 |
| `device` | ENT-011 端末 | なし | BD-07 2章 ENT-011 |
| `registration_code` | ENT-012 登録コード | なし | BD-07 2章 ENT-012 |
| `sender_key` | ENT-013 配信元の鍵 | なし | BD-07 2章 ENT-013 |
| `research_topic` | ENT-014 研究課題（CR-020） | なし | BD-07 2章 ENT-014 |
| `research_report` | ENT-015 週報（CR-020） | なし | BD-07 2章 ENT-015 |
| `research_approach_seen` | ENT-006 内容の状態の「確かめた方法」（CR-024） | 内容の状態の中の並びを、方法ごとの1行に分けた。方法の番号の重なりと「足すだけ」を制約で守り、週報の置き換えで消えないようにするため。`content_state` は種類によらない表なので、週報だけの列を足さない（NFR-004） | 週報1件に、今週足した方法の数まで（週に数件） |
| `essence_set` | ENT-016 本質のセット（CR-026） | 4コマの画像を、別の表にせず同じ行の列（種類、中身の BLOB、受け取った日時）に持たせた。画像はセット1つに1枚までで、セットの無い日付の画像は受け取らない（BD-02 FN-030）ため | 約365件／年 |
| `essence_answer` | ENT-017 本質の答え（CR-026） | なし | 約365件／年 |
| `capture` | ENT-023 書き残し（CR-031） | 内容の写しを JSON の1列（`content_copy_json`）にした。書いたときの値を残し、後で内容が置き換わっても変えないため | 1日数件 |
| `memo_followup` | ENT-024 メモの続き（CR-032） | 主キーを書き残しの番号にした（`/memo` 1件に1つ）。候補と想起を JSON の1列にした。どちらも3件までで、まとめて置き換え、1件ずつ引かないため | `capture` の memo と同じ数 |
| `notice` | ENT-025 知らせ（CR-033） | 見出しと届いた日時は `content` に持ち、`notice` は送り元、slug、重さ、本文、最初に届いた日時を持つ。内容の種類の1つにして、既読と保存と検索と AI に質問を共通の仕組みで使うため。送り元と slug の組を一意にする | 1日数件 |
| `vocab_word` | ENT-026 単語（CR-034） | 語の一意は大文字と小文字を区別しない（`COLLATE NOCASE`）。台帳の md の9列に書き出せるよう、文字の列に改行と `|` を許さない | 今 304件、年に数百件増える |
| `books_list` | ENT-028 教材の候補の一覧（CR-036） | 内容（`content`）の種類 books の中身。月は一意 | 月に1件 |
| `books_candidate` | ENT-029 教材の候補（CR-036） | 一覧と sharpen の候補の ID の組で一意。選択と選んだ日時の組を検査制約で守る | 1か月に10〜30件（60件まで） |
| `thinking_topic` | ENT-030 お題（CR-038） | 日付を主キーにする | 年に約260件 |
| `thinking_record` | ENT-031 思考トレの記録（CR-038） | 日付を主キーにし、`thinking_topic` を参照する。段の順を検査制約で守る | 年に約260件 |
| `design_link` | ENT-032 デザインのリンク（CR-043） | URL を一意にする。解析した日時と AI の結果の組を検査制約で守る | 年に数百件 |
| `design_entry` | ENT-033 デザインの解析結果（CR-044） | 件の名前を一意にする。出どころとリンクと件の名前の組を検査制約で守る。スクリーンショットは列の最後に置く（一覧で読まない） | 初めに約1,000件、その後は年に数百件 |
| `design_part` | ENT-034 パーツ（CR-045） | パーツの名前を主キーにする | 約30件 |
| `design_part_example` | ENT-035 パーツの実例（CR-045） | パーツと番号の組を主キーにし、パーツの中で件の名前を一意にする。パーツを消すと消える。画像は列の最後に置く（一覧で読まない） | 約180件 |
| `kura_keep` | ENT-036 蔵に入れた内容（CR-050） | 内容を主キーにし、1つの内容に1行だけにする。3つの版の大小を検査制約で守る | 1日数件 |
| `kura_keep_note` | ENT-037 蔵に入れた内容の一言（CR-050） | 内容と文の組を一意にする | 1日数件 |
| `vocab_answer` | ENT-027 単語の答え（CR-034） | 答えた日付の列（`answered_on`）を別に持つ。その日のやり直しの残りを日付で引くため | 1日数十件 |
| `search_index` | 物理のみ（ENT-001、ENT-002、ENT-003、ENT-015、ENT-016 の検索の写し） | FN-018 の検索（大文字と小文字、全角と半角を区別せず、空白で区切った言葉を全て含む。Q-081 の答え）を、NFR-001 の時間に収めるため。FTS5 の仮想のテーブルにする（3章） | `content` と同じ数 |
| `schema_migration` | 物理のみ | 当てたマイグレーションを残すため（5章） | マイグレーションの数 |
| `job_lock` | 物理のみ | 定期ジョブの多重起動を防ぐ印（DD-05 4章。RV16-03） | 動いているジョブの数（0〜2 行） |

### 2.2 カラム定義

#### `content`（ENT-001）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `content_id` | 内容ID | INTEGER | 不可 | なし | 主キー（AUTOINCREMENT） |
| `kind` | 種類 | TEXT | 不可 | なし | 検査制約 空でない。値（BD-07 4.2 の情報の種類）は DD-01 M14 の種類の一覧で確かめる。種類を足すときに表を作り直さずに済むよう、値の検査制約を置かない（NFR-004。RV16-05） |
| `title` | 見出し | TEXT | 不可 | なし | 検査制約 空でなく、改行を含まない。上限の文字数は受け取りで確かめる（BD-06、DD-04） |
| `target_date` | 対象日 | TEXT | 不可 | なし | 日付の検査（1章） |
| `received_at` | 届いた日時 | TEXT | 不可 | なし | 日時の検査（1章） |
| `delivery_id` | 受け取りの記録ID | INTEGER | 可 | なし | 外部キー `delivery`。削除と更新は拒否する。BAT-002 が先に空にする（2.3） |

#### `article`（ENT-002）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `content_id` | 内容ID | INTEGER | 不可 | なし | 主キー。外部キー `content`。削除と更新は拒否する |
| `slug` | slug | TEXT | 不可 | なし | 検査制約 12文字で、0〜9 と a〜f だけ（BD-07 4.1） |
| `guide_md` | 案内 | TEXT | 不可 | なし | なし |
| `source_url` | 元の記事の URL | TEXT | 不可 | なし | 検査制約 `http://` か `https://` で始まる（BD-07 4.1 URL、NFR-018） |
| `image_url` | 画像の URL | TEXT | 可 | なし | 検査制約 空でなければ `http://` か `https://` で始まる |
| `theme` | テーマ | TEXT | 不可 | なし | 検査制約 空でない |

#### `english_set`（ENT-003）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `content_id` | 内容ID | INTEGER | 不可 | なし | 主キー。外部キー `content`。削除と更新は拒否する |
| `learning_theme` | 学習テーマ | TEXT | 不可 | なし | 検査制約 空でない |
| `lesson_body_md` | 教材の本文 | TEXT | 不可 | なし | 検査制約 空でない |
| `closing_md` | 締めの一言 | TEXT | 可 | なし | なし |
| `problems_json` | 問題の一覧 | TEXT | 不可 | なし | JSON の検査（1章）。検査制約 JSON の配列で、1〜60件 |
| `reading_json` | 読む教材 | TEXT | 可 | なし | 空でなければ JSON の検査 |
| `raw_payload_json` | 届いたセットの原文 | TEXT | 不可 | なし | JSON の検査 |

#### `essence_set`（ENT-016。CR-026）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `content_id` | 内容ID | INTEGER | 不可 | なし | 主キー。外部キー `content`。削除と更新は拒否する |
| `unit_title` | 単元の名前 | TEXT | 不可 | なし | 検査制約 空でない |
| `lesson_body_md` | レッスン | TEXT | 不可 | なし | 検査制約 空でない |
| `closing_md` | 締めの一言 | TEXT | 可 | なし | なし |
| `problems_json` | 問題の一覧 | TEXT | 不可 | なし | JSON の検査（1章）。検査制約 JSON の配列で、1〜60件 |
| `raw_payload_json` | 届いたセットの原文 | TEXT | 不可 | なし | JSON の検査 |
| `image_media_type` | 4コマの画像の種類 | TEXT | 可 | なし | 検査制約 `image/jpeg` か `image/png` |
| `image_data` | 4コマの画像の中身 | BLOB | 可 | なし | 検査制約 2,097,152 バイトまで |
| `image_received_at` | 4コマの画像を受け取った日時 | TEXT | 可 | なし | 日時の検査。検査制約 画像の3つの列は全て空か全て空でない |

#### `essence_answer`（ENT-017。CR-026）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `content_id` | 内容ID | INTEGER | 不可 | なし | 主キー。外部キー `essence_set`。削除と更新は拒否する |
| `answers_json` | 答えの一覧 | TEXT | 不可 | なし | JSON の検査。検査制約 JSON の配列 |
| `completed_at` | 完了した日時 | TEXT | 不可 | なし | 日時の検査 |
| `grading_json` | 返った採点 | TEXT | 可 | なし | 空でなければ JSON の検査と、JSON の配列 |
| `graded_at` | 採点した日時 | TEXT | 可 | なし | 日時の検査。検査制約 `grading_json` と `graded_at` は両方空か両方空でない |

#### `capture`（ENT-023。CR-031）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `capture_id` | 書き残しの番号 | INTEGER | 不可 | なし | 主キー。自動採番（消した番号を使い回さない） |
| `kind` | 種類 | TEXT | 不可 | なし | 検査制約 `memo`、`try`、`neta`、`kura`（CR-049）のどれか |
| `body_text` | 本人の文 | TEXT | 不可 | なし | 検査制約 空でなく、4,000 文字まで |
| `content_id` | 開いていた内容 | INTEGER | 可 | なし | 外部キー `content`。削除と更新は拒否する。検査制約 `kind` が `memo` なら空でない |
| `content_copy_json` | 内容の写し | TEXT | 可 | なし | 空でなければ JSON の検査。検査制約 `content_id` と両方空か両方空でない |
| `created_at` | 書いた日時 | TEXT | 不可 | なし | 日時の検査 |
| `taken_at` | 渡した日時 | TEXT | 可 | なし | 日時の検査 |
| `conversation_id` | 残した会話（CR-032） | INTEGER | 可 | なし | 外部キー `conversation`。削除と更新は拒否する。CR-032 の前に残した行は空 |

#### `memo_followup`（ENT-024。CR-032）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `capture_id` | 書き残しの番号 | INTEGER | 不可 | なし | 主キー。外部キー `capture`。削除と更新は拒否する |
| `state` | 状態 | TEXT | 不可 | なし | 検査制約 `awaiting_candidates`、`awaiting_restatement`、`awaiting_recall`、`done` のどれか（BD-07 4.2） |
| `candidates_json` | 概念の候補 | TEXT | 可 | なし | 空でなければ JSON の検査と、1〜3件の JSON の配列。検査制約 `candidates_at` と両方空か両方空でない。候補待ちなら空、それ以外は空でない |
| `candidates_at` | 候補を受けた日時 | TEXT | 可 | なし | 日時の検査 |
| `restatement_text` | 本人の言い直し | TEXT | 可 | なし | 検査制約 空でなく、1,000 文字まで。`no_concept` が 1 なら空 |
| `no_concept` | 今回は概念なし | INTEGER | 不可 | 0 | 真偽の検査 |
| `restated_at` | 言い直した日時 | TEXT | 可 | なし | 日時の検査。検査制約 言い直しか概念なしがあるときだけ空でない。想起・下書き待ちと完了では空でない |
| `restatement_taken_at` | 言い直しを渡した日時 | TEXT | 可 | なし | 日時の検査。検査制約 完了なら空でない |
| `recalls_json` | 想起 | TEXT | 可 | なし | 空でなければ JSON の検査と、0〜3件の JSON の配列 |
| `draft_md` | 投稿の下書き | TEXT | 可 | なし | 4,000 文字まで。検査制約 `no_concept` が 1 なら空。完了から30日で空にする（FN-022） |
| `completed_at` | 完了した日時 | TEXT | 可 | なし | 日時の検査。検査制約 完了と、`completed_at` と `recalls_json` が両方空でないことが同じ |

#### `notice`（ENT-025。CR-033）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `content_id` | 内容ID | INTEGER | 不可 | なし | 主キー。外部キー `content`。削除と更新は拒否する |
| `sender` | 送り元 | TEXT | 不可 | なし | 検査制約 `vuln-watch`、`brain-capture`、`sharpen`、`se`、`kura-capture` のどれか（`sharpen` と `se` は CR-037、`kura-capture` は CR-049）。一意（`sender`、`slug` の組） |
| `slug` | slug | TEXT | 不可 | なし | 検査制約 空でなく、200 文字まで、改行を含まない。一意（同上） |
| `level` | 重さ | TEXT | 不可 | なし | 検査制約 `alert`、`read` のどれか（BD-07 4.2） |
| `severity` | 危険度 | TEXT | 可 | なし | 検査制約 空か、`critical`、`high`、`medium`、`low` のどれか（本人の要望 2026-11-29） |
| `body_md` | 本文 | TEXT | 不可 | なし | 検査制約 100,000 文字まで（空でよい） |
| `first_received_at` | 最初に届いた日時 | TEXT | 不可 | なし | 日時の検査 |

- `content` の行は `kind` notice、`delivery_id` は空（受け取りの記録を作らない。DD-02 FN-049）。
#### `vocab_word`（ENT-026。CR-034）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `word_id` | 単語の番号 | INTEGER | 不可 | なし | 主キー。自動採番 |
| `word` | 語 | TEXT | 不可 | なし | 一意（大文字と小文字を区別しない）。検査制約 空でなく、100 文字まで、改行と `|` なし |
| `meaning` | 意味 | TEXT | 不可 | なし | 検査制約 空でなく、200 文字まで、改行と `|` なし |
| `example` | 例 | TEXT | 不可 | なし | 検査制約 300 文字まで、改行と `|` なし（空でよい） |
| `state` | 状態 | TEXT | 不可 | なし | 検査制約 `unlearned`、`learning` のどれか |
| `first_date` | 初出日 | TEXT | 不可 | なし | 日付の検査 |
| `last_date` | 最終提示日 | TEXT | 可 | なし | 日付の検査 |
| `streak` | 連続正解 | INTEGER | 不可 | 0 | 検査制約 0 以上 |
| `next_date` | 次回提示日 | TEXT | 可 | なし | 日付の検査。検査制約 学習中なら `last_date` と `next_date` が空でない |
| `last_result` | 直近の結果 | TEXT | 不可 | 空 | 検査制約 300 文字まで、改行と `|` なし |
| `added_by` | 足した人 | TEXT | 不可 | なし | 検査制約 `sharpen`、`owner`、`import` のどれか |

#### `vocab_answer`（ENT-027。CR-034）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `answer_id` | 答えの番号 | INTEGER | 不可 | なし | 主キー。自動採番 |
| `word_id` | 単語の番号 | INTEGER | 不可 | なし | 外部キー `vocab_word`。語を消すと一緒に消える（`ON DELETE CASCADE`。M41 も先に消す） |
| `answered_at` | 答えた日時 | TEXT | 不可 | なし | 日時の検査 |
| `answered_on` | 答えた日 | TEXT | 不可 | なし | 日付の検査 |
| `kind` | 種類 | TEXT | 不可 | なし | 検査制約 `learned`、`answer`、`retry` のどれか |
| `grade` | 判定 | TEXT | 可 | なし | 検査制約 空か `o`、`d`、`x`。`kind` が learned のときだけ空 |
| `given` | 書いた英語 | TEXT | 不可 | 空 | 検査制約 200 文字まで |

#### `books_list`（ENT-028。CR-036）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `content_id` | 内容ID | INTEGER | 不可 | なし | 主キー。外部キー `content`。削除と更新は拒否する |
| `month` | 月 | TEXT | 不可 | なし | 一意。検査制約 `YYYY-MM` の形（月は01〜12） |
| `first_received_at` | 最初に届いた日時 | TEXT | 不可 | なし | 日時の検査 |

#### `books_candidate`（ENT-029。CR-036）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `candidate_row_id` | 候補の番号 | INTEGER | 不可 | なし | 主キー。自動採番 |
| `content_id` | 内容ID | INTEGER | 不可 | なし | 外部キー `books_list`。削除と更新は拒否する。一意（`content_id`、`candidate_key` の組） |
| `candidate_key` | 候補の ID | TEXT | 不可 | なし | 一意（同上）。検査制約 1〜64 文字で英数字と `.`、`_`、`-` だけ |
| `position` | 並び順 | INTEGER | 不可 | なし | 検査制約 0 以上 |
| `lane` | テーマの区分 | TEXT | 不可 | なし | 検査制約 `liberal`、`en` のどれか |
| `theme` | テーマの名前 | TEXT | 不可 | なし | 検査制約 空でなく、100 文字まで、改行なし |
| `title` | 書名 | TEXT | 不可 | なし | 検査制約 空でなく、200 文字まで、改行なし |
| `author` | 著者 | TEXT | 不可 | 空 | 検査制約 200 文字まで、改行なし |
| `published_year` | 出版年 | INTEGER | 可 | なし | 検査制約 1000〜2100 |
| `kind` | 種類 | TEXT | 不可 | なし | 検査制約 `book`、`doc`、`paper`、`course` のどれか |
| `reason_md` | 理由 | TEXT | 不可 | なし | 検査制約 空でなく、4,000 文字まで |
| `score` | 点数 | REAL | 可 | なし | 検査制約 0〜100 |
| `url` | リンク | TEXT | 可 | なし | 検査制約 `http://` か `https://` で始まり、2,000 文字まで |
| `selection` | 選択 | TEXT | 不可 | `undecided` | 検査制約 `undecided`、`read`、`skip` のどれか |
| `selected_at` | 選んだ日時 | TEXT | 可 | なし | 日時の検査。検査制約 `selection` が `undecided` のときだけ空 |

#### `thinking_topic`（ENT-030。CR-038）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `thinking_date` | 日付 | TEXT | 不可 | なし | 主キー。日付の検査 |
| `kind` | 種目 | TEXT | 不可 | なし | 検査制約 `question`、`judgment`、`taste`、`refutation`、`connection` のどれか |
| `theme` | テーマ | TEXT | 不可 | なし | 検査制約 空でなく、200 文字まで、改行なし |
| `topic_md` | お題 | TEXT | 不可 | なし | 検査制約 空でなく、8,000 文字まで |
| `answer_format_md` | 回答の型 | TEXT | 不可 | なし | 検査制約 空でなく、4,000 文字まで |
| `evidence_md` | 証拠パック | TEXT | 可 | なし | 検査制約 60,000 文字まで |
| `adversary_role_md` | 反論の役の指示 | TEXT | 不可 | なし | 検査制約 空でなく、40,000 文字まで |
| `judge_role_md` | 評価の役の指示 | TEXT | 不可 | なし | 検査制約 空でなく、40,000 文字まで |
| `weakness_log_md` | 弱点ログ | TEXT | 可 | なし | 検査制約 20,000 文字まで |
| `received_at` | 届いた日時 | TEXT | 不可 | なし | 日時の検査 |

#### `thinking_record`（ENT-031。CR-038）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `thinking_date` | 日付 | TEXT | 不可 | なし | 主キー。外部キー `thinking_topic`。削除と更新は拒否する |
| `opened_at` | 初めて開いた日時 | TEXT | 不可 | なし | 日時の検査 |
| `v1_text`、`v1_confidence`、`v1_locked_at` | v1、確信度、確定した日時 | TEXT、INTEGER、TEXT | 可 | なし | 3つとも空か3つとも値。文は 4,000 文字まで、確信度は 0〜100 の10の倍数 |
| `adversary_md`、`adversary_done_at` | 反論、完了した日時 | TEXT、TEXT | 不可、可 | 空、なし | 文は 100,000 文字まで。完了は v1 の後 |
| `v2_text`、`v2_confidence`、`v2_locked_at` | v2、確信度、確定した日時 | TEXT、INTEGER、TEXT | 可 | なし | v1 と同じ。反論の完了の後だけ |
| `evaluation_md`、`evaluation_done_at` | 評価、完了した日時 | TEXT、TEXT | 不可、可 | 空、なし | 文は 100,000 文字まで。完了は v2 の後 |
| `weakness_draft` | 弱点1行の下書き | TEXT | 不可 | 空 | 200 文字まで |
| `weakness`、`completed_at` | 弱点1行、完了した日時 | TEXT、TEXT | 可 | なし | 2つとも空か2つとも値。200 文字まで改行なし。評価の完了の後だけ |
#### `design_link`（ENT-032。CR-043）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `design_id` | 番号 | INTEGER | 不可 | なし | 主キー。自動採番 |
| `url` | URL | TEXT | 不可 | なし | 一意。検査制約 `http://` か `https://` で始まり（大文字と小文字は区別しない）、2,048 文字まで、空白と改行なし |
| `note` | メモ | TEXT | 不可 | 空 | 検査制約 500 文字まで |
| `kind` | 種類 | TEXT | 可 | なし | 検査制約 空か `site`、`gallery`、`components`、`other` のどれか |
| `created_at` | 残した日時 | TEXT | 不可 | なし | 日時の検査 |
| `analyzed_at` | 解析した日時 | TEXT | 可 | なし | 日時の検査 |
| `detected_kind` | AI が見分けた種類 | TEXT | 可 | なし | 検査制約 空か `kind` と同じ値のどれか。`analyzed_at` が空なら空 |
| `result_note` | 一言の結果 | TEXT | 可 | なし | 検査制約 1,000 文字まで。`analyzed_at` が空なら空 |

#### `design_entry`（ENT-033。CR-044）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `entry_id` | 番号 | INTEGER | 不可 | なし | 主キー。自動採番 |
| `entry_key` | 件の名前 | TEXT | 不可 | なし | 一意。検査制約 英小文字か数字で始まり、英小文字、数字、`.`、`_`、`-` の100文字まで |
| `source` | 出どころ | TEXT | 不可 | なし | 検査制約 `nexus`、`vogue` のどちらか |
| `design_id` | リンク | INTEGER | 可 | なし | 一意。外部キー `design_link`。削除と更新は拒否する（リンクを消すときは M47 が先にこの行を消す）。検査制約 `source` が `nexus` なら値があり `entry_key` が `nexus-{design_id}`、`vogue` なら空で `entry_key` が `nexus-` で始まらない |
| `url` | URL | TEXT | 不可 | なし | `design_link` の `url` と同じ検査制約（一意にはしない） |
| `title` | 題名 | TEXT | 不可 | なし | 検査制約 1〜200 文字 |
| `kind` | 種類 | TEXT | 不可 | なし | 検査制約 `site`、`gallery`、`components`、`other` のどれか |
| `tastes_json` | テイスト | TEXT | 不可 | なし | JSON の検査。検査制約 JSON の配列で1〜10個（各要素の形は M10 が確かめる） |
| `summary` | 特徴 | TEXT | 不可 | なし | 検査制約 1〜400 文字 |
| `parts_json` | パーツ | TEXT | 不可 | `[]` | JSON の検査。検査制約 JSON の配列で30個まで |
| `received_at` | 受けた日時 | TEXT | 不可 | なし | 日時の検査 |
| `updated_at` | 置き換えた日時 | TEXT | 不可 | なし | 日時の検査 |
| `screenshot_type` | 画像の種類 | TEXT | 可 | なし | 検査制約 空か `image/jpeg`、`image/webp`。`screenshot` と、両方空か両方値 |
| `screenshot` | スクリーンショット | BLOB | 可 | なし | 検査制約 307,200 バイト（300 KiB）まで |

#### `design_part`（ENT-034。CR-045）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `part_key` | パーツの名前 | TEXT | 不可 | なし | 主キー。検査制約 英小文字で始まり、英字、数字、`-` の40文字まで |
| `name_ja` | 日本語の名前 | TEXT | 不可 | なし | 検査制約 1〜40 文字 |
| `name_en` | 英語の名前 | TEXT | 不可 | なし | 検査制約 1〜60 文字 |
| `description` | 説明 | TEXT | 不可 | なし | 検査制約 1〜200 文字 |
| `part_group` | まとまり | TEXT | 不可 | なし | 検査制約 `section`、`element` のどちらか |
| `sort_order` | 並びの順 | INTEGER | 不可 | なし | 検査制約 0〜999 |
| `received_at` | 受けた日時 | TEXT | 不可 | なし | 日時の検査 |
| `updated_at` | 置き換えた日時 | TEXT | 不可 | なし | 日時の検査 |

#### `design_part_example`（ENT-035。CR-045）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `part_key` | パーツ | TEXT | 不可 | なし | 主キー（`part_key`、`position` の組）。外部キー `design_part`。削除はつられて消す |
| `position` | 番号 | INTEGER | 不可 | なし | 主キー（同上）。検査制約 1〜6 |
| `entry_key` | 件の名前 | TEXT | 不可 | なし | 一意（`part_key`、`entry_key` の組）。`design_entry` の `entry_key` と同じ検査制約（外部キーにしない。解析結果より先に届くことがあるため） |
| `title` | 題名 | TEXT | 不可 | なし | 検査制約 1〜200 文字 |
| `url` | URL | TEXT | 不可 | なし | `design_link` の `url` と同じ検査制約 |
| `image_type` | 画像の種類 | TEXT | 不可 | なし | 検査制約 `image/jpeg`、`image/webp` のどちらか |
| `image` | 画像 | BLOB | 不可 | なし | 検査制約 1〜307,200 バイト（300 KiB） |

#### `kura_keep`（ENT-036。CR-050）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `content_id` | 内容 | INTEGER | 不可 | なし | 主キー。外部キー `content`。削除と更新は拒否する |
| `keep_key` | 見分ける名前 | TEXT | 不可 | なし | 一意。検査制約 16 文字 |
| `content_copy_json` | 内容の写し | TEXT | 不可 | なし | 検査制約 JSON として読める |
| `is_kept` | 入れてあるか | INTEGER | 不可 | なし | 検査制約 0、1 |
| `kept_at` | 入れた日時 | TEXT | 不可 | なし | 日時の検査 |
| `revision` | 版 | INTEGER | 不可 | なし | 検査制約 1以上 |
| `handed_revision` | 渡した版 | INTEGER | 不可 | 0 | 検査制約 0 から `revision` まで |
| `taken_revision` | 受け取られた版 | INTEGER | 不可 | 0 | 検査制約 0 から `handed_revision` まで |

#### `kura_keep_note`（ENT-037。CR-050）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `note_id` | 一言の番号 | INTEGER | 不可 | なし | 主キー。自動採番 |
| `content_id` | 内容 | INTEGER | 不可 | なし | 外部キー `kura_keep`。削除と更新は拒否する。一意（`content_id`、`body_text` の組） |
| `body_text` | 本文 | TEXT | 不可 | なし | 検査制約 空白だけでなく 4,000 文字まで |
| `created_at` | 書いた日時 | TEXT | 不可 | なし | 日時の検査 |

#### `article_relation`（ENT-004）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `from_content_id` | 関係の元 | INTEGER | 不可 | なし | 主キー（`from_content_id`、`to_content_id` の組）。外部キー `article`。削除と更新は拒否する |
| `to_content_id` | 関係の先 | INTEGER | 不可 | なし | 主キー（同上）。外部キー `article`。削除と更新は拒否する。検査制約 `from_content_id` と違う |
| `relation_type` | 関係の種類 | TEXT | 不可 | なし | 検査制約 `follow_up`、`background`、`same_actor`、`related_topic` のどれか（BD-07 4.2） |
| `reason` | 関係の根拠 | TEXT | 不可 | なし | 検査制約 空でない |
| `judged_at` | 判定した日時 | TEXT | 不可 | なし | 日時の検査 |
| `is_active` | 有効 | INTEGER | 不可 | 1 | 真偽の検査 |

- 同じ2つの記事の関係を向きを問わず1件にする規則（BD-07 ENT-004）は、3章の一意の式の索引で守る。

#### `english_answer`（ENT-005）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `content_id` | 内容ID | INTEGER | 不可 | なし | 主キー。外部キー `english_set`。削除と更新は拒否する |
| `answers_json` | 答えの一覧 | TEXT | 不可 | なし | JSON の検査。検査制約 JSON の配列 |
| `completed_at` | 完了した日時 | TEXT | 不可 | なし | 日時の検査 |

#### `content_state`（ENT-006）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `content_id` | 内容ID | INTEGER | 不可 | なし | 主キー。外部キー `content`。削除と更新は拒否する |
| `opened_at` | 開いた日時 | TEXT | 可 | なし | 空でなければ日時の検査 |
| `is_read` | 既読 | INTEGER | 不可 | 0 | 真偽の検査 |
| `read_at` | 既読にした日時 | TEXT | 可 | なし | 空でなければ日時の検査。検査制約 `is_read` が 1 なら空でない |
| `is_saved` | 保存 | INTEGER | 不可 | 0 | 真偽の検査 |
| `saved_at` | 保存した日時 | TEXT | 可 | なし | 空でなければ日時の検査。検査制約 `is_saved` が 1 なら空でない |

#### `conversation`（ENT-007）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `conversation_id` | 会話ID | INTEGER | 不可 | なし | 主キー（AUTOINCREMENT） |
| `target_content_id` | 対象の内容 | INTEGER | 可 | なし | 外部キー `content`。削除と更新は拒否する |
| `question_target_json` | 対象の箇所 | TEXT | 可 | なし | 空でなければ JSON の検査。検査制約 `target_content_id` が空でなければ空でない |
| `started_at` | 始めた日時 | TEXT | 不可 | なし | 日時の検査 |
| `last_spoken_at` | 最後に話した日時 | TEXT | 不可 | なし | 日時の検査 |
| `summary_md` | 会話の要約 | TEXT | 可 | なし | なし |
| `summary_last_message_id` | 要約に含めた最後の発言 | INTEGER | 可 | なし | 外部キー `message`。削除と更新は拒否する。検査制約 `summary_md` が空でなければ空でない |

#### `message`（ENT-008）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `message_id` | 発言ID | INTEGER | 不可 | なし | 主キー（AUTOINCREMENT） |
| `conversation_id` | 会話ID | INTEGER | 不可 | なし | 外部キー `conversation`。削除と更新は拒否する |
| `speaker` | 話し手 | TEXT | 不可 | なし | 検査制約 `owner` か `ai`（BD-07 4.2） |
| `body_md` | 本文 | TEXT | 不可 | `''` | 検査制約 `speaker` が `owner` なら空でない（作成中の応答だけが空でよい） |
| `sent_at` | 送った日時 | TEXT | 不可 | なし | 日時の検査 |
| `reply_state` | 応答の状態 | TEXT | 可 | なし | 検査制約 空か、`writing`、`done`、`failed`、`cancelled` のどれか（BD-07 4.2） |
| `reply_to_message_id` | 答える質問 | INTEGER | 可 | なし | 外部キー `message`。削除と更新は拒否する。一意 |
| `ai_input_copy` | AI に渡した内容の写し | TEXT | 可 | なし | なし（必須の条件は 2.3） |

- 検査制約（話し手ごとの持ち方。BD-07 ENT-008 の一貫性の規則）: `speaker` が `owner` なら `reply_state`、`reply_to_message_id`、`ai_input_copy` は全て空。`speaker` が `ai` なら `reply_state` と `reply_to_message_id` は空でない。

#### `ai_run`（ENT-009）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `ai_run_id` | 実行ID | INTEGER | 不可 | なし | 主キー（AUTOINCREMENT） |
| `purpose` | 目的 | TEXT | 不可 | なし | 検査制約 `answer`、`relate`、`summarize` のどれか（BD-07 4.2） |
| `state` | 状態 | TEXT | 不可 | `queued` | 検査制約 `queued`、`running`、`done`、`failed`、`cancelled` のどれか |
| `reply_message_id` | 応答の発言 | INTEGER | 可 | なし | 外部キー `message`。削除と更新は拒否する |
| `summary_conversation_id` | 要約する会話 | INTEGER | 可 | なし | 外部キー `conversation`。削除と更新は拒否する |
| `relate_delivery_id` | 判定する受け取り | INTEGER | 可 | なし | 外部キー `delivery`。削除と更新は拒否する |
| `attempt` | 回目 | INTEGER | 不可 | 1 | 検査制約 1以上 |
| `created_at` | 作った日時 | TEXT | 不可 | なし | 日時の検査 |
| `started_at` | 始めた日時 | TEXT | 可 | なし | 空でなければ日時の検査。検査制約 `state` が `running`、`done`、`failed` なら空でない |
| `finished_at` | 終わった日時 | TEXT | 可 | なし | 空でなければ日時の検査。検査制約 `state` が `done`、`failed`、`cancelled` なら空でない |
| `failure_reason` | 失敗の理由 | TEXT | 可 | なし | 検査制約 `state` が `failed` なら空でない |
| `stop_requested` | 止める求め | INTEGER | 不可 | 0 | 真偽の検査 |
| `web_search_count` | ウェブの検索の回数 | INTEGER | 不可 | 0 | 検査制約 0以上 |
| `web_fetch_count` | ページの読み取りの回数 | INTEGER | 不可 | 0 | 検査制約 0以上 |
| `folder_read_count` | フォルダの読み取りの回数 | INTEGER | 不可 | 0 | 検査制約 0以上 |

- 検査制約（目的に合う1つだけを持つ。BD-07 ENT-009 の一貫性の規則）: `purpose` が `answer` なら `reply_message_id` だけ、`summarize` なら `summary_conversation_id` だけ、`relate` なら `relate_delivery_id` だけが空でない。

#### `delivery`（ENT-010）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `delivery_id` | 記録ID | INTEGER | 不可 | なし | 主キー（AUTOINCREMENT） |
| `sender` | 配信元 | TEXT | 不可 | なし | 検査制約 `brain-harness`、`sharpen`、`brain-research` のどれか（BD-07 4.2。`brain-research` は CR-020） |
| `target_date` | 対象日 | TEXT | 可 | なし | 空でなければ日付の検査。検査制約 `result` が `accepted` なら空でない |
| `received_at` | 受け取った日時 | TEXT | 不可 | なし | 日時の検査 |
| `item_count` | 件数 | INTEGER | 不可 | なし | 検査制約 0以上 |
| `result` | 結果 | TEXT | 不可 | なし | 検査制約 `accepted` か `rejected` |
| `rejection_reason` | 断った理由 | TEXT | 可 | なし | 検査制約 `result` が `rejected` なら空でない |

#### `device`（ENT-011）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `device_id` | 端末ID | INTEGER | 不可 | なし | 主キー（AUTOINCREMENT） |
| `device_name` | 端末の名前 | TEXT | 不可 | なし | 一意。検査制約 空でない |
| `device_key_hash` | 端末の鍵の照合値 | TEXT | 不可 | なし | 一意。検査制約 空でない。作り方は DD-02 |
| `registered_at` | 登録した日時 | TEXT | 不可 | なし | 日時の検査 |
| `last_used_at` | 最後に使った日時 | TEXT | 不可 | なし | 日時の検査 |

#### `registration_code`（ENT-012）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `code_hash` | コードの照合値 | TEXT | 不可 | なし | 主キー。検査制約 空でない |
| `device_name` | 端末の名前 | TEXT | 不可 | なし | 検査制約 空でない |
| `issued_at` | 出した日時 | TEXT | 不可 | なし | 日時の検査 |
| `expires_at` | 有効な期限 | TEXT | 不可 | なし | 日時の検査。検査制約 `issued_at` より後 |

#### `sender_key`（ENT-013）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `sender` | 配信元 | TEXT | 不可 | なし | 主キー。検査制約 `brain-harness`、`sharpen`、`brain-research`、`brain-capture`、`vuln-watch`、`se`、`vogue`、`kura-capture` のどれか（`brain-research` は CR-020、`brain-capture` は CR-031、`vuln-watch` は CR-033、`se` は CR-037、`vogue` は CR-043、`kura-capture` は CR-049） |
| `key_hash` | 鍵の照合値 | TEXT | 不可 | なし | 一意。検査制約 空でない。作り方は DD-02 |
| `issued_at` | 用意した日時 | TEXT | 不可 | なし | 日時の検査 |

#### `research_topic`（ENT-014。CR-020）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `topic_id` | 課題番号 | INTEGER | 不可 | なし | 主キー（AUTOINCREMENT） |
| `topic_key` | 課題の ID | TEXT | 不可 | なし | 一意。検査制約 1〜64文字で、a〜z、0〜9、`-` だけ（Q-096 の答え） |
| `title` | 課題名 | TEXT | 不可 | なし | 検査制約 空でなく、改行を含まない。200文字までは受け取りで確かめる |
| `status` | 状態 | TEXT | 不可 | なし | 検査制約 `active` か `ended`（BD-07 4.2 課題の状態） |
| `last_week` | 最後に届いた週 | INTEGER | 不可 | なし | 検査制約 1以上 |
| `last_received_at` | 最後に届いた日時 | TEXT | 不可 | なし | 日時の検査 |

#### `research_report`（ENT-015。CR-020）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `content_id` | 内容ID | INTEGER | 不可 | なし | 主キー。外部キー `content`。削除と更新は拒否する |
| `topic_id` | 課題番号 | INTEGER | 不可 | なし | 外部キー `research_topic`。削除と更新は拒否する。`topic_id` と `week` の組で一意（3章 `research_report_week_uq`。RD-03 R23） |
| `week` | 何週目か | INTEGER | 不可 | なし | 検査制約 1以上 |
| `sent_on` | 送った日 | TEXT | 不可 | なし | 日付の検査 |
| `status` | 状態 | TEXT | 不可 | なし | 検査制約 `active` か `ended` |
| `answer_md` | 現時点の答え | TEXT | 不可 | なし | 検査制約 空でない |
| `approaches_json` | 方法の一覧 | TEXT | 不可 | なし | JSON の検査（1章）。検査制約 JSON の配列（件数の上限は CR-024 で外した。`0003` で検査制約を直した） |
| `steps_json` | 段の一覧（CR-024） | TEXT | 可 | なし | 空でなければ JSON の検査。検査制約 JSON の配列で、0〜30件 |
| `step_changes_md` | 段の変更の案（CR-024） | TEXT | 可 | なし | なし |
| `unknowns_md` | まだ分かっていないこと | TEXT | 不可 | `''` | なし（空の文字を許す） |
| `changes_md` | 今週の変化 | TEXT | 不可 | なし | 検査制約 空でない |

- `approaches_json` の1件は `{ "title", "howToMd", "sourceUrls", "marks", "counterMd" }` と、あれば `"no"`、`"step"`（CR-024）（BD-06 IF-005 3.2 の名前のまま）。出典の数は持たず、読むときに `sourceUrls` の数で数える（Q-088 の答え）。
- `steps_json` の1件は `{ "no", "title", "status" }`（BD-06 IF-005 3.2 の名前のまま。送られた順。CR-024）。

#### `research_approach_seen`（ENT-006 の確かめた方法。CR-024）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `content_id` | 内容ID | INTEGER | 不可 | なし | 外部キー `research_report`。削除と更新は拒否する。`content_id` と `approach_no` の組で主キー |
| `approach_no` | 方法の番号 | INTEGER | 不可 | なし | 検査制約 1以上 |
| `seen_at` | 確かめた日時 | TEXT | 不可 | なし | 日時の検査 |

- 方法の番号がその週報の `approaches_json` にあるかは制約で守らず、DD-02 FN-027 の手順 8 で確かめる。週報を置き換えて番号が消えても行は残し、画面に出さないだけにする（RD-03 R26）。

#### `search_index`（物理のみ）

FTS5 の仮想のテーブルで、分け方は `trigram`（大文字と小文字を区別しない設定）にする。

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `content_id` | 物理のみ（`content` の内容ID。索引にしない列） | 文字か数（FTS5 は型を持たない） | - | なし | なし（外部キーは FTS5 に付けられない。2.3） |
| `body` | 物理のみ（ENT-001 見出し、ENT-002 案内、ENT-003 教材の本文、ENT-015 現時点の答えと方法の見出し（CR-020）を、改行でつないで NFKC で正規化し、小文字にした文） | 同上 | - | なし | なし |

- NFKC の正規化は、全角と半角を区別しないため（Q-081 の答え）に、業務層が入れる前に行う。SQLite の関数では行えないので、トリガーにしない（3章）。

#### `schema_migration`（物理のみ）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `version` | 物理のみ（マイグレーションの番号） | INTEGER | 不可 | なし | 主キー |
| `name` | 物理のみ（マイグレーションのファイルの名前） | TEXT | 不可 | なし | なし |
| `applied_at` | 物理のみ（当てた日時） | TEXT | 不可 | なし | 日時の検査 |

#### `job_lock`（物理のみ）

| カラム名 | 対応する属性 | 型と桁 | NULL | 既定値 | 制約 |
|---|---|---|---|---|---|
| `job_name` | 物理のみ（`backup` か `purge`） | TEXT | 不可 | なし | 主キー |
| `pid` | 物理のみ（動いているプロセスの番号） | INTEGER | 不可 | なし | 検査制約 1以上 |
| `started_at` | 物理のみ（始めた日時） | TEXT | 不可 | なし | 日時の検査 |

### 2.3 制約で守らない規則

| 規則 | どこで守るか | 制約で表さない理由 |
|---|---|---|
| `content` の種類がニュースなら `article` が1件、英語なら `english_set` が1件、週報なら `research_report` が1件あり、2つ以上は無い（BD-07 ENT-001、ENT-002、ENT-003、ENT-015） | DD-02 の FN-001、FN-007、FN-025 の手順（M13、M15、M16。内容と中身を1つのトランザクションで作る。DD-05） | 別のテーブルの行の有無は、検査制約で書けないため |
| 同じ対象日の同じ slug の記事は1つ（BD-07 ENT-002 の一意。RD-03 R01） | DD-02 の FN-001 の手順（置き換えるか作るかを、トランザクションの中で対象日と slug で探して決める）と、DD-05 の書き込みの排他 | 対象日は `content`、slug は `article` にあり、テーブルをまたぐ一意は制約で書けないため。対象日を `article` にも写すと、2か所の値がずれ得るので写さない |
| 問題の一覧の問題番号が重ならない。答えの形が「選ぶ」なら、正解が選択肢のどれかと同じ（BD-07 ENT-003） | M16 の受け取りの形の確かめ（zod。ADR-019） | JSON の中の項目どうしの関係は、検査制約で書くと読めなくなるため |
| 完了したときに、答えの問題番号は問題の一覧にある番号だけで、全ての問題に採点がある（BD-07 ENT-005） | DD-02 の FN-012 の手順 | 別のテーブルの JSON との比べは、検査制約で書けないため |
| 開いた日時は一度入れたら変えない（BD-07 ENT-006） | DD-02 の FN-004、FN-009 の手順（空のときだけ入れる更新にする） | 前の値と比べる制約は、トリガーでしか書けないため（トリガーは使わない。3章） |
| AI の発言で、応答の状態が完了か失敗なら、渡した内容の写しがある（BD-07 ENT-008） | M25 の手順（渡す内容を組み立てて写しを残してから AI を呼ぶ。DD-02） | AI Runner が写しを残す前に止まり、そのまま失敗にすることがある（BD-02 FN-015 異常系）。制約にすると、その失敗を残せなくなる。写しの無い失敗は DD-06 の記録で見分ける |
| AI の実行の状態は、BD-02 3章の遷移の順にだけ進む | M20（遷移前の状態を条件にした更新。DD-05） | 前の値と比べる制約は、トリガーでしか書けないため |
| `search_index` は、`content` と `article`、`english_set` の今の値と同じ | M13 が、内容を作るか置き換えるのと同じトランザクションで、`search_index` の行を消して入れ直す（DD-05） | FTS5 の仮想のテーブルは外部キーを持てず、NFKC の正規化は SQLite の関数で行えないため |
| BAT-002 で消す順: 1年より前の `ai_run` を消し、1年より前の `delivery` を指す `content` の受け取りの記録ID を空にし、残った `ai_run` から指されていない1年より前の `delivery` を消す | DD-02 の FN-022 の手順（M29） | 外部キーの削除を拒否にしているので、順を違えると消せずに止まる。記事の関係の判定は受け取りの数分後に作るので、その判定がまだ1年に満たないあいだは受け取りを残し、次の月に消す（BD-02 5.3 の「消すのが遅れても影響しない」に収まる） |

## 3. 索引とビュー

| 索引 | テーブル | カラムの並び | 一意 | 使う処理 |
|---|---|---|---|---|
| 主キー | 2.2 の各テーブル | 2.2 の主キー | 一意 | - |
| `content_english_date_uq` | `content` | `kind`、`target_date`（`kind` が `english` の行だけの部分の索引） | 一意 | BD-07 ENT-001 の一意（英語は種類と対象日で1つ）。FN-007 の置き換え |
| `content_essence_date_uq` | `content` | `kind`、`target_date`（`kind` が `essence` の行だけの部分の索引） | 一意 | BD-07 ENT-001 の一意（本質は種類と対象日で1つ）。FN-007 の置き換え、FN-013、FN-029、FN-030 の日付で引く（CR-026） |
| `capture_pending_ix` | `capture` | `capture_id`（`taken_at` が空の行だけの部分の索引） | - | FN-044 のまだ渡していない書き残しを古い順に読む（CR-031） |
| `capture_conversation_ix` | `capture` | `conversation_id`（空でない行だけの部分の索引） | - | FN-045 の会話の書き残しを読む（CR-032） |
| `memo_followup_state_ix` | `memo_followup` | `state`、`restatement_taken_at` | - | FN-048 のまだ渡していない言い直し、FN-020 の言い直し待ちの数（CR-032） |
| `notice_level_ix` | `notice` | `level` | - | FN-020 の読んでいない要対応の数（CR-033）。送り元と slug の一意の索引は FN-049 の置き換えで引く |
| `vocab_word_due_ix` | `vocab_word` | `state`、`next_date` | - | FN-051 の復習の語、FN-020 の復習の数（CR-034） |
| `vocab_answer_day_ix` | `vocab_answer` | `answered_on`、`word_id` | - | FN-051、FN-053 のその日のやり直しの残り（CR-034） |
| `books_candidate_order_ix` | `books_candidate` | `content_id`、`lane`、`position` | - | FN-058 の候補の並び、FN-020 の未選択の数（CR-036）。月の一意の索引は FN-057 の置き換えと FN-059 で引く。FN-059 は内容ID で引いて `position` の順に並べる（1か月で60件まで） |
| `design_link_pending_ix` | `design_link` | `design_id`（`analyzed_at` が空の行だけの部分の索引） | - | FN-067 のまだ解析していないリンクを古い順に読む（CR-043）。URL の一意の索引は FN-065 の同じ URL の確かめで引く。FN-066 の一覧は年に数百件なので `created_at` の索引を持たない |
| `design_entry_received_ix` | `design_entry` | `received_at` の降順、`entry_id` の降順 | - | FN-069 の一覧を受けた日時の新しい順に読む（CR-044）。件の名前とリンクの一意の索引は FN-068 の作るか置き換えるの確かめと、FN-066 の一緒に消すことで引く |
| `content_kind_date_ix` | `content` | `kind`、`target_date` | - | FN-002（7日前までの記事）、FN-003（日付の図）、FN-008（教材の一覧） |
| `content_received_ix` | `content` | `received_at` | - | FN-017、FN-018 の新しい順の並び、FN-020 |
| `content_delivery_ix` | `content` | `delivery_id` | - | FN-022（受け取りの記録ID を空にする） |
| `article_slug_ix` | `article` | `slug` | - | FN-001（同じ対象日の同じ slug を探す） |
| `article_relation_pair_uq` | `article_relation` | `min(from_content_id, to_content_id)`、`max(from_content_id, to_content_id)`（式の索引） | 一意 | BD-07 ENT-004 の「向きを問わず1件」。FN-002 の置き換え |
| `article_relation_to_ix` | `article_relation` | `to_content_id` | - | FN-003、FN-004（関係の先から引く） |
| `content_state_saved_ix` | `content_state` | `saved_at`（`is_saved` が 1 の行だけの部分の索引） | - | FN-019 |
| `content_state_unread_ix` | `content_state` | `content_id`（`is_read` が 0 の行だけの部分の索引） | - | FN-017 |
| `conversation_target_ix` | `conversation` | `target_content_id`、`last_spoken_at` | - | FN-014（前の会話の一覧） |
| `conversation_last_ix` | `conversation` | `last_spoken_at` | - | FN-014（ホームから開いたときの一覧） |
| `message_conversation_ix` | `message` | `conversation_id`、`message_id` | - | FN-014、FN-015（直近の発言） |
| `message_reply_to_uq` | `message` | `reply_to_message_id` | 一意 | BD-07 ENT-008 の一意（1つの質問に応答は1つ） |
| `ai_run_thinking_ix` | `ai_run` | `thinking_date`、`purpose` | - | FN-061 の目的ごとの一番新しい実行、FN-062 の送り直し（CR-038） |
| `ai_run_queue_ix` | `ai_run` | `state`、`purpose`、`created_at` | - | M20 の次を拾う（FN-002、FN-015）、状態を返す API の待ちの数 |
| `ai_run_reply_ix` | `ai_run` | `reply_message_id` | - | FN-016 |
| `ai_run_summary_ix` | `ai_run` | `summary_conversation_id` | - | FN-015（同じ会話の要約が動いているか） |
| `ai_run_delivery_ix` | `ai_run` | `relate_delivery_id` | - | FN-022（指されている受け取りを残す） |
| `ai_run_finished_ix` | `ai_run` | `state`、`finished_at` | - | FN-020（直近24時間の失敗。BD-11 M02） |
| `ai_run_created_ix` | `ai_run` | `created_at` | - | FN-022 |
| `delivery_date_ix` | `delivery` | `target_date`、`sender`、`result` | - | FN-020（未着。BD-11 M01） |
| `delivery_received_ix` | `delivery` | `received_at` | - | FN-022 |
| `registration_code_expires_ix` | `registration_code` | `expires_at` | - | FN-023（有効な期限を過ぎたコードを消す） |
| `research_report_week_uq` | `research_report` | `topic_id`、`week` | 一意 | BD-07 ENT-015 の一意（RD-03 R23）。FN-025 の置き換え、FN-027 の週の一覧（CR-020） |
| `research_topic_received_ix` | `research_topic` | `last_received_at` | - | FN-026 の新しい順（CR-020） |
| 主キー（`content_id`、`approach_no`） | `research_approach_seen` | `content_id`、`approach_no` | 一意 | FN-027 の確かめた方法を内容ID で読む（CR-024） |
| FTS5 の索引 | `search_index` | `body`（trigram） | - | FN-018 |

- 検索の言葉の扱い（FN-018）: 業務層は、言葉を `body` と同じく NFKC で正規化して小文字にし、空白で区切る。3文字以上の言葉は FTS5 の一致で、2文字以下の言葉は `body` の部分の一致（`LIKE`）で探し、全ての言葉を AND でつなぐ。trigram は3文字より短い言葉を索引で探せないためである。2文字以下の言葉は表の全体を読むので、件数が増えると遅くなる。4章の量では1年目は NFR-001 の時間に収まる見込みだが、確かめていない。DD-10 の性能の試験で確かめる。
- ビュー: 使わない。一覧の組み立ては業務層の SQL に書く（DD-01 M22 の外に SQL を書かないため、1か所に集まる）。
- トリガーとプロシージャ: 使わない。SQLite にプロシージャは無い。トリガーで書ける規則（2.3 の前の値と比べる規則）も、業務層の更新の条件で守り、規則を書く場所を DD-02 の1か所にそろえる。
- パーティション: 使わない。SQLite に区画の機能は無く、期間で消す `ai_run` と `delivery` は年に数千件で、`created_at` と `received_at` の索引で消せる（4章）。

## 4. 容量の見積り

1行の大きさは BD-01 7章 量の見積りの値を使う。保存期間の終わりの件数は、消さないテーブルは1年分で数え、年ごとに同じだけ増えるとする。

テーブルごとの容量:

| テーブル | 1年の件数 | 1行の大きさ | 1年の容量 | 根拠 |
|---|---|---|---|---|
| `content` | 最大 約18,000 | 約0.3 KB | 約5 MB | BD-07 2章、1行は見出しと日時 |
| `article` | 最大 約18,000（ふだんは約3,650） | 約2 KB | 最大 約36 MB | BD-01 7章（1件 2 KB は確かめていない見積り） |
| `english_set` | 約365 | 約60 KB | 約22 MB | BD-01 7章の1日約30 KB に、届いた原文の写しを足した（同じ中身を2回持つ） |
| `article_relation` | 約18,000 | 約0.3 KB | 約5 MB | 1件の記事に関係が5件までと置いた（確かめていない見積り。BD-07 2章は見込めないとした） |
| `english_answer` | 約365 | 約5 KB | 約2 MB | 60問の答えと採点 |
| `content_state` | 最大 約18,000 | 約0.1 KB | 約2 MB | 日時と真偽だけ |
| `conversation` | 約3,650 | 約2.5 KB | 約9 MB | 要約を2 KB と置いた（確かめていない見積り） |
| `message` | 約7,300 | 約20 KB | 約146 MB | BD-01 7章（渡した内容の写しを含む。確かめていない見積り） |
| `ai_run` | 約4,500（1年で消す） | 約0.3 KB | 約1.4 MB（増えない） | BD-07 2章 ENT-009 |
| `delivery` | 約730（1年で消す） | 約0.2 KB | 約0.2 MB（増えない） | BD-07 2章 ENT-010 |
| `device`、`registration_code`、`sender_key` | 数件 | 約0.2 KB | 1 MB 未満 | BD-07 2章 |
| `research_topic` | 年に十数件 | 約0.3 KB | 1 MB 未満 | BD-07 2章 ENT-014（CR-020） |
| `research_report` | 年に最大 約160 | 最大 256 KiB（ふだんは約30 KB と置いた。確かめていない見積り） | 最大 約40 MB（ふだんは約5 MB） | BD-07 2章 ENT-015、BD-06 IF-005（CR-020） |
| `research_approach_seen` | 年に最大 約500（課題3個で週に数件） | 約0.1 KB | 1 MB 未満 | BD-07 2章 ENT-006（CR-024） |
| `essence_set` | 約365 | 約30 KB と、4コマの画像の約270 KB（新規レッスンの日だけ。週に4日） | 約70 MB | BD-07 2章 ENT-016（CR-026）。画像は2026-11-28 の JPEG で見積った |
| `essence_answer` | 約365 | 約3 KB | 約1 MB | 1〜3問の答えと返しの文 |
| `capture` | 約2,000（1日数件と置いた。確かめていない見積り） | 約20 KB（内容の写しを含む） | 約40 MB | BD-07 2章 ENT-023（CR-031） |
| `memo_followup` | `capture` の memo と同じ（年に数百と置いた。確かめていない見積り） | 約8 KB（候補、言い直し、想起、下書きの上限の合計。下書きは30日で消す） | 約3 MB | BD-07 2章 ENT-024（CR-032） |
| `notice` | 約2,000（1日数件と置いた。確かめていない見積り） | 約5 KB（本文を含む。上限は約100,000文字） | 約10 MB | BD-07 2章 ENT-025（CR-033） |
| `vocab_word` | 約2,000（今 304件。年に数百件と置いた。確かめていない見積り） | 約0.3 KB | 1 MB 未満 | BD-07 2章 ENT-026（CR-034） |
| `vocab_answer` | 約20,000（1日数十件と置いた。確かめていない見積り） | 約0.1 KB | 約2 MB | BD-07 2章 ENT-027（CR-034） |
| `books_list` | 約60（年に12件、5年と置いた） | 約0.1 KB | 1 MB 未満 | BD-07 2章 ENT-028（CR-036） |
| `books_candidate` | 約1,800（1か月に30件と置いた。確かめていない見積り） | 約2 KB（理由を含む） | 約4 MB | BD-07 2章 ENT-029（CR-036） |
| `thinking_topic` | 約1,300（年に約260件、5年） | 約60 KB（役の指示と証拠パックを含む） | 約80 MB | BD-07 2章 ENT-030（CR-038） |
| `thinking_record` | 約1,300 | 約20 KB | 約26 MB | BD-07 2章 ENT-031（CR-038） |
| `design_link` | 約2,500（年に約500件、5年と置いた。確かめていない見積り） | 約0.5 KB | 約1.3 MB | BD-07 2章 ENT-032（CR-043） |
| `design_entry` | 約3,000（初めの約1,000件と、年に約400件、5年と置いた。確かめていない見積り） | 約100 KB（スクリーンショットの目安。文は約2 KB） | 約300 MB | BD-07 2章 ENT-033（CR-044）。スクリーンショットの目安（横 720 ピクセル、100 KiB 前後）を守れば、初めの約1,000件で約100 MB |
| `search_index` | 最大 約18,000 | 元の文の約3.7倍 | 最大 約150 MB | 元の文は `article` と `english_set` の文で約40 MB。倍率は、日本語と英語の混じった文 2,000件（約2.9 MB）を trigram で入れて測った（2026-11-24。DB は約10.9 MB で約3.7倍） |
| 索引（主キー以外） | - | - | 約10 MB | 上の表の合計の数%と置いた |

全体の容量と余裕:

- 全体: 1年に最大で約390 MB 増える（ふだんの1日10件なら約250 MB）。CR-026 の本質で約70 MB を足し、最大で約460 MB になる。BD-01 7章の約200 MB と検索の索引の「数倍」を合わせた見積りと食い違わない。
- 余裕: 5年で約2 GB、バックアップ7日分（BD-02 5.3）で約14 GB。2026-11-23 の Mac mini の空き約400 GB（BD-01 7章）と別のディスクに対し、見込みの2倍の余裕を見ても足りる。DD-09 のストレージのパラメータは、この表を根拠にする。

## 5. スキーマの変更の手順（マイグレーション）

| 項目 | 決まり |
|---|---|
| 変更の道具と置き場所 | 外の道具は使わない。M21（DD-01）に、番号の順にファイルを当てる小さな仕組みを置く。ファイルは `src/server/db/migrations/` に `NNNN-<kebab-case の名前>.sql`（4桁の番号。0001 から）で置く。1つのファイルを1つのトランザクションで当て、当てたら `schema_migration` に番号を書く。一度当てたファイルは直さず、直すときは新しい番号のファイルを足す |
| 当てる時機 | Web サーバが起動したときに、まだ当てていないファイルを全て当ててから要求を受け付ける。AI Runner、定期ジョブ、管理のコマンドは、起動したときに `schema_migration` の最後の番号が自分の知る番号と同じかを確かめ、違えば何もせずに終わり、ログに残す（AI Runner は launchd が起動し直す。BD-01 4章）。2つのプロセスが同時に当てないよう、当てるのは Web サーバだけにする |
| 全ての環境で同じ手順 | 本番、試験、開発（BD-01 4章）で、同じファイルを同じ仕組みで当てる。試験の DB は空から全てのファイルを当てて作る |
| 稼働中に変えるときの手順 | 止めて変える。利用者は本人1人で、短い時間止めてよい（BD-11 6章 リリース）。順は、OP08 でバックアップを取る → OP02 で Web サーバと AI Runner を止める → 新しいコードに替える → Web サーバを起動する（ファイルが当たる）→ AI Runner を起動する。列を足すときは、既定値を付けるか空を許して足す。型を変える、列を消す、制約を変えるときは、SQLite が表を直接変えられないので、同じファイルの中で新しい表を作り、行を写し、古い表を消して名前を替える。そのあいだは外部キーの検査を止め、終わりに `PRAGMA foreign_key_check` で確かめる |
| 外部キーの検査を止めて当てるファイル（CR-020） | 検査制約を変えるために表を作り直すファイル（`0002-research-report.sql` の `delivery`、`sender_key`）は、1行目に `-- nexus:foreign-keys-off` と書く。M21 は、その印のあるファイルだけ、トランザクションの外で `PRAGMA foreign_keys = OFF` にしてから、トランザクションの中で当て、確定の前に `PRAGMA foreign_key_check` を読み、1行でも返れば戻して E17 で止める。終わったら（失敗しても）`PRAGMA foreign_keys = ON` に戻す。`PRAGMA foreign_keys` はトランザクションの中では変えられない（SQLite の文書）ため、トランザクションの外で変える |
| `0002-research-report.sql` の中身（CR-020） | (1) `delivery` と `sender_key` を、`sender` の検査制約に `brain-research` を足した形で作り直す（新しい表を作り、行を写し、古い表を消し、名前を替える。索引 `delivery_date_ix`、`delivery_received_ix` も作り直す）。(2) `research_topic`、`research_report` と、3章の索引を作る。既存の行の値は変えない。件数は `delivery` が最大で約730件、`sender_key` が2件で、当てる時間は1秒未満の見込み（ファイルの先頭のコメントに書く） |
| 戻すとき | 戻すためのファイルは書かない。変える前に取ったバックアップを OP07 で戻す（利用者が1人で、戻す時点のデータの差を本人が判断できるため） |
| `0003-research-roadmap.sql` の中身（CR-024） | 1行目に `-- nexus:foreign-keys-off` と書く。(1) `research_report` を、`approaches_json` の件数の検査制約を外し、`steps_json` と `step_changes_md`（どちらも空を許す）を足した形で作り直す（新しい表を作り、行を写し、古い表を消し、名前を替える。索引 `research_report_week_uq` も作り直す）。写した行の `steps_json` と `step_changes_md` は空にする。(2) `research_approach_seen` を作る。件数は `research_report` が数十件で、当てる時間は1秒未満の見込み（ファイルの先頭のコメントに書く） |
| `0004-essence.sql` の中身（CR-026） | `essence_set`、`essence_answer` と、3章の索引 `content_essence_date_uq` を作る。既存の表は変えないので、外部キーの検査は止めない |
| `0005-capture.sql` の中身（CR-031） | (1) `sender_key` を、`sender` の検査制約に `brain-capture` を足した形で作り直す（新しい表を作り、行を写し、古い表を消し、名前を替える）。`sender_key` を参照する表は無いので、外部キーの検査は止めない。(2) `capture` と、3章の索引 `capture_pending_ix` を作る |
| `0006-memo-followup.sql` の中身（CR-032） | `capture` に `conversation_id`（空を許し、既定値は空）を `ALTER TABLE … ADD COLUMN` で足し、3章の索引 `capture_conversation_ix` を作る。`memo_followup` と、3章の索引 `memo_followup_state_ix` を作り、今ある `capture` の `kind` が `memo` の行ごとに候補待ちの行を作る。既存の表は変えないので、外部キーの検査は止めない。件数は数件で、当てる時間は1秒未満の見込み（ファイルの先頭のコメントに書く） |
| `0007-notice.sql` の中身（CR-033） | (1) `sender_key` を、`sender` の検査制約に `vuln-watch` を足した形で作り直す（新しい表を作り、行を写し、古い表を消し、名前を替える。`0005-capture.sql` と同じ）。`sender_key` を参照する表は無いので、外部キーの検査は止めない。(2) `notice` と、3章の索引 `notice_level_ix` を作る。件数は `sender_key` が数件で、当てる時間は1秒未満の見込み（ファイルの先頭のコメントに書く） |
| `0008-vocab.sql` の中身（CR-034） | `vocab_word`、`vocab_answer` と、3章の索引 `vocab_word_due_ix`、`vocab_answer_day_ix` を作る。既存の表は変えないので、外部キーの検査は止めない。sharpen の台帳は移行のファイルでは取り込まず、切り替えの日に管理のコマンド `vocab import` で取り込む（DD-02 FN-056） |
| `0009-books.sql` の中身（CR-036） | `books_list`、`books_candidate` と、3章の索引 `books_candidate_order_ix` を作る。既存の表は変えないので、外部キーの検査は止めない。`sender_key` は変えない（sharpen の鍵に連携を足すのは M12 の一覧だけ） |
| `0010-notice-senders.sql` の中身（CR-037） | (1) `sender_key` を、`sender` の検査制約に `se` を足した形で作り直す（`0007-notice.sql` と同じ。参照する表は無い）。(2) `notice` を、`sender` の検査制約に `sharpen`、`se` を足した形で作り直し、行を写し、索引 `notice_level_ix` を作り直す（`notice` を参照する表は無いので、外部キーの検査は止めない）。値は変えない。件数は数件〜数千件で、当てる時間は1秒未満の見込み |
| `0011-thinking.sql` の中身（CR-038） | 1行目に `-- nexus:foreign-keys-off` と書く。(1) `thinking_topic`、`thinking_record` を作る。(2) `ai_run` を、目的の検査制約に `adversary`、`judge` を足し、`thinking_date`（空を許し、外部キー `thinking_record`）と「目的に合う1つだけを持つ」検査制約を足した形で作り直す（新しい表を作り、行を写し、古い表を消し、名前を替え、索引6つと `ai_run_thinking_ix` を作る）。値は変えない。`ai_run` は1年分で数千件の見込みで、当てる時間は数秒の見込み |
| `0012-design-link.sql` の中身（CR-043） | (1) `sender_key` を、`sender` の検査制約に `vogue` を足した形で作り直す（`0010-notice-senders.sql` と同じ。参照する表は無いので、外部キーの検査は止めない）。値は変えない。(2) `design_link` と、3章の索引 `design_link_pending_ix` を作る |
| `0013-design-entry.sql` の中身（CR-044） | `design_entry` と、3章の索引 `design_entry_received_ix` を作る。既存の表は変えないので、外部キーの検査は止めない。`sender_key` は変えない（vogue の鍵に連携を足すのは M12 の表だけ） |
| `0014-design-part.sql` の中身（CR-045） | `design_part` と `design_part_example` を作る。既存の表は変えないので、外部キーの検査は止めない。`sender_key` は変えない（vogue の鍵に IF-023 を足すのは M12 の表だけ） |
| `0016-capture-kura.sql` の中身（CR-049） | 1行目に `-- nexus:foreign-keys-off` と書く（`memo_followup` が `capture` を参照するため）。(1) `capture` を、`kind` の検査制約に `kura` を足した形で作り直す（新しい表を作り、行を写し、自動採番の最後の番号を `sqlite_sequence` に引き継ぎ、古い表を消し、名前を替え、索引 `capture_pending_ix` と `capture_conversation_ix` を作り直す）。(2) `sender_key` を、`sender` の検査制約に `kura-capture` を足した形で作り直す。(3) `notice` を、`sender` の検査制約に `kura-capture` を足した形で作り直し、索引 `notice_level_ix` を作り直す。値は変えない。件数は数件〜数千件で、当てる時間は1秒未満の見込み |
| `0017-kura-keep.sql` の中身（CR-050） | `kura_keep` と `kura_keep_note` を作る。既存の表は変えないので、外部キーの検査は止めない。`sender_key` は変えない（kura-capture の鍵に IF-024 を足すのは M12 の表だけ） |
| 既存データの変換 | `0002-research-report.sql`（CR-020）と `0003-research-roadmap.sql`（CR-024）は表を作り直して行を写すだけで、値は変えない。`0004-essence.sql`（CR-026）は表を足すだけで、`0005-capture.sql`（CR-031）は `sender_key` を作り直して行を写すだけで値は変えず、`0006-memo-followup.sql`（CR-032）は既存の値を変えずに行を足すだけで、`0007-notice.sql`（CR-033）は `sender_key` を作り直して行を写すだけで値は変えず、`0008-vocab.sql`（CR-034）と `0009-books.sql`（CR-036）は表を足すだけで、`0010-notice-senders.sql`（CR-037）は `sender_key` と `notice` を、`0011-thinking.sql`（CR-038）は `ai_run` を作り直して行を写すだけで値は変えず、cerebellum にある今までの教養の記録は取り込まない（Q-110 の答え）。それより前は該当なし（最初の版）。これまでのニュースと教材は取り込まない（Q-011 の答え）。後の版でデータの値を変えるときは、そのマイグレーションの中に変換の SQL を書き、件数と時間の見込みをそのファイルの先頭のコメントに書く |

## 6. 上流との対応

| ENT（BD-07） | テーブル | 論理と違う形 |
|---|---|---|
| ENT-001 | `content` | なし |
| ENT-002 | `article` | なし |
| ENT-003 | `english_set` | なし |
| ENT-004 | `article_relation` | なし |
| ENT-005 | `english_answer` | なし |
| ENT-006 | `content_state` | なし |
| ENT-007 | `conversation` | なし |
| ENT-008 | `message` | なし |
| ENT-009 | `ai_run` | なし |
| ENT-010 | `delivery` | なし |
| ENT-011 | `device` | なし |
| ENT-012 | `registration_code` | なし |
| ENT-013 | `sender_key` | なし |
| ENT-014 | `research_topic` | なし（CR-020） |
| ENT-015 | `research_report` | なし（CR-020） |
| ENT-028 | `books_list` | なし（CR-036） |
| ENT-029 | `books_candidate` | なし（CR-036） |
| ENT-030 | `thinking_topic` | なし（CR-038） |
| ENT-031 | `thinking_record` | なし（CR-038） |
| ENT-032 | `design_link` | なし（CR-043） |
| ENT-033 | `design_entry` | なし（CR-044） |
| ENT-034 | `design_part` | なし（CR-045） |
| ENT-035 | `design_part_example` | なし（CR-045） |
| ENT-036 | `kura_keep` | なし（CR-050） |
| ENT-037 | `kura_keep_note` | なし（CR-050） |
| ENT-006（確かめた方法。CR-024） | `research_approach_seen` | 方法ごとの1行に分けた（2.1） |
| 物理のみ | `search_index` | FN-018 の検索のための写し（2.1） |
| 物理のみ | `schema_migration` | マイグレーションの記録（5章。NFR-005、NFR-023） |
| 物理のみ | `job_lock` | 多重起動を防ぐ印（NFR-023、NFR-024。DD-05 4章） |

- BD-07 の ENT-001〜ENT-015 は、全てこの表にある。
- BD-07 3章の全ての属性は、2.2 の「対応する属性」の列にある。
- BD-07 の一貫性の規則（ENT-001、ENT-002、ENT-003、ENT-004、ENT-005、ENT-006、ENT-008、ENT-009）と BD-02 3章の状態の遷移は、2.2 の制約か 2.3 にある。
- エンティティに対応しないテーブル（`search_index`、`schema_migration`、`job_lock`）は、2.1 に理由を書いた。

## 7. 未決事項

この書類で起こした未決事項は無い。
