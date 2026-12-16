---
status: draft
範囲: 思考トレ（sharpen のお題の受け取り IF-019。FN-060）、Thinking の画面と答えの確定（SCR-020。FN-061）、反論と評価の AI の実行（FN-062）、弱点1行（FN-063）、sharpen が記録を読む口（IF-020。FN-064）、ホームの HUD の Thinking とカード（SCR-001）。CR-038。壁打ちの回（教養×Thinking 統合設計）と、ホームの Essence と Thinking のボタンの統合。CR-046
---

# 21. Thinking（思考トレ） 仕様

**親**: [`00-overview.md`](./00-overview.md) ｜ **担当**: Backend、Frontend ｜ **範囲**: 思考トレ（sharpen のお題の受け取り IF-019。FN-060）、Thinking の画面と答えの確定（SCR-020。FN-061）、反論と評価の AI の実行（FN-062）、弱点1行（FN-063）、sharpen が記録を読む口（IF-020。FN-064）、ホームの HUD の Thinking とカード（SCR-001）。CR-038。壁打ちの回とボタンの統合は CR-046（10章）

設計の正本は `docs/upstream/` の上流工程の書類である。この仕様書は、DD-11 実装単位一覧が書き出した実装への引き渡しで、設計の中身を書き写さず、書類と節で指す。CR-038（2026-11-30 RD-01 SH01 が承認）で足した。

## 1. 目的

sharpen の思考トレ（`/thinking-gym`）を NEXUS でできるようにする（REQ-053、REQ-054。2026-11-29 本人決定「思考トレを iPad で毎日したい」）。お題と役の指示は sharpen が作って送り、NEXUS は進行と反論・評価の AI の実行と記録を受け持つ。

## 2. 入出力

入力: sharpen のお題（`ThinkingTopicPayload`）、本人の答えと確信度（`ThinkingAnswerBody`）、弱点1行（`ThinkingWeaknessBody`）。出力: DD-04 の思考トレの8つの operation の応答、Thinking の画面、ホームの HUD の Thinking とカード、AI の実行（目的 adversary、judge）。

## 3. 処理詳細

- DD-02 FN-060〜FN-064、FN-020（`thinking`）、3章 P06（反論と評価の送り直し）、P07（反論と評価の決まりの文と渡す内容）。
- 画面の見た目: BD-03 SCR-020、SCR-001（O01、O16）。撮った画像を本人が見て確かめる（色とアイコンは本人が決める。Q-146 の答え）。

## 4. 設定値・確定値

- 確信度は 0〜100 の10刻みで必須（Q-147）。答えは 4,000 文字まで、弱点1行は 200 文字まで改行なし（Q-148）。
- v1 と v2 は確定の前に MSG-073 で確かめ、確定したら直せない（Q-149）。v1 の前は証拠パックを返さない（RD-03 R54）。
- 反論と評価の AI にはツールを渡さず、`--model opus` を付ける（X-02 ADR-023。Q-143）。質問の1日10回とは別に数える。1回目の失敗（E09〜E11）は1回だけ自動で送り直す。
- 評価の最後の「弱点: …」の行を下書きにする（Q-148）。
- 終えていないお題は持ち越して、今日のお題と並べて出す（Q-150、Q-153）。~~土日はお題が無い（Q-144）~~ CR-046 から土日もお題を受け取り、お休みの日は無い（`isRestDay` はいつも偽）。ホームのカードは「{種目}・{進み具合}・持ち越し {n}件」、お題が無ければ「今日のお題」か「持ち越し {n}件」だけ（Q-151、Q-154。CR-046 で「今日はお休み」をやめた）。
- 所要時間は初めて開いた時刻から弱点1行の確定まで（分。Q-152、Q-155）。
- 同じ日付のお題は v1 の確定の前だけ置き換える（RD-03 R59）。
- チャットの入口を置かず、Explore の検索の対象にしない（Q-145）。

## 5. インターフェース

DD-04 `listThinking`、`getThinking`、`openThinking`、`putThinkingAnswer`、`putThinkingWeakness`、`retryThinkingRun`、`postThinkingTopic`、`getThinkingRecordForSender` と、`getHome` の `thinking`（`docs/api/openapi.yaml`）。BD-06 IF-004（目的 adversary、judge）。CR-046 で `postThinkingTurn`、`postThinkingTimer` と、AI の実行の目的 sparring、weakness を足した（10章）。

## 6. エラー処理

MSG-003、MSG-019、MSG-032〜MSG-034、MSG-072〜MSG-077（BD-09 1.1）。DD-06 E01〜E06、E08〜E13、E16。

## 7. スコープ外

（CR-046）採点（翌朝に sharpen が IF-020 の記録から%を付ける）、お題と原則の選び方、今日の本質と壁打ち役の指示を作ること、進み具合（7つの能力・23分野）の画面。どれも sharpen の受け持ち（教養×Thinking 統合設計 4〜6 節）。


sharpen の側の作業（契約 `docs/Thinking Gym.md` と `thinking-gym/SKILL.md` を NEXUS で進める形に直す、平日の毎朝お題と調査を作って IF-019 で送る、IF-020 で記録を読んで `thinking/sessions/` と `docs/弱点ログ.md` に書く）。週次の振り返り（sharpen に残す）。

## 8. 関連仕様

- [`00-overview.md`](./00-overview.md)
- [`04-ai-runner.md`](./04-ai-runner.md)
- [`07-contents.md`](./07-contents.md)
- [`11-home.md`](./11-home.md)

## 9. 実装単位

- [x] [Backend] マイグレーション `0011-thinking.sql`（`thinking_topic`、`thinking_record`、`ai_run` に目的 adversary・judge と `thinking_date`）、M22 の読み書き、M45 の思考トレ（受け取り、一覧、中身、開く、確定、送り直し、弱点1行、記録、ホームの値）、配信元 sharpen に IF-019、IF-020、入口の8つの operation、`getHome` の `thinking` を作り、`docs/api/openapi.yaml` に足す（FN-060、FN-061、FN-063、FN-064、FN-020、DD-01 M10・M11・M12・M20・M22・M45、DD-02、DD-03、DD-04、BD-06 IF-019・IF-020、CR-038、Q-141〜Q-145、Q-147〜Q-155）
  - 受け入れ基準: DD-10 TC202、TC203、TC206、TC207、TC102 が通る
- [x] [Backend] AI Runner の目的 adversary と judge（M25。渡す内容と決まりの文、文の書き足し、弱点の行の読み取り、1回の自動の送り直し）と、M26 の `--model opus` を作る（FN-062、DD-01 M20・M25・M26、DD-02 FN-062・3章 P06・P07、X-02 ADR-023、CR-038、Q-143）
  - 受け入れ基準: DD-10 TC204、TC205 が通る
- [x] [Frontend] Thinking の画面（M46。`/thinking`。今日のお題、持ち越し、過去の記録、1本道の段、確定の確認、処理中の読み直し、送り直す）と、ホームの円形 HUD の9つ目の Thinking とカードを作る（FN-061〜FN-063、FN-020、DD-01 M01・M02・M46、BD-03 SCR-020、SCR-001、Q-146〜Q-154、CR-038）
  - 受け入れ基準: DD-10 TC208、TC209 が通る; 幅 390 ピクセルと iPad の幅（1180 ピクセル）で撮った画面を本人が見て、Thinking のアイコンと色を決める
- [x] [人間] sharpen の契約と thinking-gym を NEXUS で進める形に直し、平日の毎朝お題を IF-019 で送り、IF-020 で記録を読む処理を sharpen に作り、本番で思考トレを確かめる（IF-019、IF-020、BD-11、CR-038）（2026-12-01 本人が本番の画面で Thinking が出ていることを確かめた。2026-11-30 に sharpen が 2026-12-01 のお題を IF-019 で初めて送り、HTTP 200 created:true）
  - 受け入れ基準: RD-15 AC53、AC54 を本番で確かめる
- [x] [Backend] 壁打ちの回（CR-046。10章）: マイグレーション `0015-thinking-sparring.sql`（お題の種目と新しい欄、記録の段の規則、`thinking_turn`、`thinking_pause`、`ai_run` の目的 sparring・weakness）、M45 の壁打ち（発言、時計、v2 の後の本質、弱点1行の案、記録）、M25 の壁打ちの発言と弱点1行の案、入口の `postThinkingTurn`・`postThinkingTimer`、`docs/api/openapi.yaml`
  - 受け入れ基準: `tests/21-thinking-sparring-api.test.ts`（TC230〜TC234）と TC102 が通る
- [x] [Frontend] 壁打ちの回の画面（時計、発言の記録、「直した答えを書く」、今日の本質、弱点1行の案、前の日の採点）と、ホームの Essence と Thinking のボタンの統合（CR-046。10章）
  - 受け入れ基準: `tests/21-thinking-sparring-screen.test.tsx`（TC235）と TC209 が通る; 幅 390 ピクセルと iPad の幅（1180 ピクセル）で撮った画面を本人が見る
- [ ] [人間] sharpen が IF-019 で `sparringRoleMd`・`essenceMd`・`previousScoreMd` と新しい種目のお題を毎日（土日も）送り、IF-020 で発言と時刻を読んで翌朝に採点する。本番に入れて確かめる（CR-046）

## 10. 壁打ちの回（CR-046）

教養×Thinking 統合設計（sharpen `docs/教養×Thinking_統合設計.md`。2026-12-13 本人承認「この形で作って」）の 9 節「NEXUS 側に要る変更」を入れた。上流工程の書類（BD・DD）への書き写しはまだしていない。この章と `docs/api/openapi.yaml` を正とする。

### 10.1 回の種類

- お題に壁打ち役の指示 `sparringRoleMd` があれば「壁打ちの回」、無ければ今までの回（反論1回 → v2 → 評価 → 弱点1行）。今までの回のお題は、今までどおり `adversaryRoleMd` と `judgeRoleMd` の両方が要る（無ければ 400、MSG-033）。詳細と記録の `mode` が `sparring` か `classic`。
- 壁打ちの回の進み具合: `not_started` → `sparring`（v1 の後、v2 の前）→ `awaiting_weakness`（v2 の後）→ `done`。反論と評価の段は通らない（その場の評価はしない。採点は翌朝の sharpen）。
- 種目に `purpose`（目的トレ）、`linkage`（つながりトレ）、`mechanism`（仕組みトレ）を足した。`taste` は今までのお題の表示のために残し、新しいお題は `mechanism` で送る。画面の名前は「目的」「つながり」「仕組み」。

### 10.2 壁打ち

- v1 を確定すると、AI の最初の発言（v1 へのいちばん強い反論）を待ちに入れる。本人は AI の発言ができてから次の発言を送れる（`postThinkingTurn`。2,000 文字まで）。往復の数に上限は無い。v2 を確定すると壁打ちを閉じ、できていない AI の発言は消す。
- AI（目的 `sparring`。ツール無し、`--model opus`）に渡す決まりの文: sharpen の `sparringRoleMd` の全文と、NEXUS が必ず足す決まり（1回400字まで、「最初の答え」「直した答え」と呼ぶ、お題の結論（主張を採るか・どれを選ぶか・賛成度）は言わない、使ってよい事実はお題・証拠パック・原則の中身だけで研究者と出典は言わない、直前の自分の発言と同じ問いをくり返さない、経過に書かれた添え書きのことに従う）。壁打ちの進め方（原則の中身の説明と確かめの問い・3段・締め）は `sparringRoleMd` に任せる（CR-047。2026-12-16 に壁打ち役を「理解させる役」に作り直した。それまでは「問い返し・反例・別の説明・見分け方・確信度のどれか1つ、原則の名前を言わない」を NEXUS が足していた）。材料は、お題、v1、証拠パック、ここまでの記録（「AI（4分）: …」「本人（6分）: …」。分はお題を開いてから数えた分）、今の経過。今日の本質と弱点ログは渡さない。
- AI の発言は 400 字で切る。超えたときは、400字の内側の最後の文の終わり（「。」「？」「！」か改行）で切る。文の終わりが200字より前にしか無ければ 400 字で切る（CR-047。それまでは 250 字で切り、文の途中で終わることがあった）。
- 数えた分が16分を過ぎた最初の AI の発言の最後に、「そろそろ答えを直す時間です。直した答えを書いてください。」を1回だけ添える。今の経過の材料で、16分を過ぎたら「この発言に添える」か「もう添えた」かを AI に知らせ、同じ意味の促しや別の問いを重ねさせない（CR-047。それまでは16分を過ぎた AI の発言すべてに添え、AI の問いと重なった）。
- 1回目の失敗（E09〜E11）は1回だけ自動で送り直す。2回目の失敗は画面に MSG-074 と「送り直す」（`retryThinkingRun` の step `sparring`）。

### 10.3 時計

- お題を初めて開いた時刻（`openedAt`）から数え、v2 の確定で止める。中断の間を除く。
- 中断（`postThinkingTimer` の `pause`）で止め、再開（`resume`）で続きから数える。
- 本人の入力（v1・発言・v2 の確定、再開、入力中の知らせ `activity`）も AI の発言も無いまま10分たったら、最後の入力の時刻で止まったとみなす（状態 `idle`）。次に本人が入力したとき、最後の入力から今までを無入力の中断（`idle`）として残す。日をまたいでも、数えた分から続ける。画面は入力中に1分に1回まで `activity` を送る。
- 画面: 残り時間（20分からの引き算）、20分を過ぎたら「+3分」の形。16分で「そろそろ答えを直す時間」、20分で音と振動（その画面で20分を越えたときに1回）と「打ち切りはしません」。打ち切りはしない。30分を過ぎたら発言の欄を閉じ、「30分を過ぎたので、壁打ちはここまでです。直した答えを書いてください。」（API も 409）。
- 画面の文字と読み上げの名前では「v1」「v2」と言わず、「最初の答え」「直した答え」と言う（2026-12-13 本人の指摘「v1とかってなに？」）。API・記録・コードの名前（v1・v2・awaiting_v2）はそのまま。AI への指示でも、本人への発言で v1・v2 と言わないよう求める。
- 記録（IF-020）: 全発言と時刻、中断（理由・中断の時刻・再開の時刻）、数えた秒（`countedSeconds`。開いてから v2 まで）と壁打ちの秒（`sparringSeconds`。v1 から v2 まで）。今までの `durationMinutes`（開いてから弱点1行まで。中断を含む）は残す。

### 10.4 v2 の後

- 今日の本質（`essenceMd`）は v2 の確定の前は返さない。v2 の後に「今日の本質」として出す。
- 弱点1行の案は AI（目的 `weakness`。ツール無し、`--model opus`）が、お題、v1、壁打ちの記録、v2、今日の本質、弱点ログから「弱点: …」の1行で作る（無ければ最初の行）。案ができる前でも本人は自分で書いて確定できる。案の失敗は「送り直す」（step `weakness`）。
- 前の日の採点（`previousScoreMd`）は、ページのいちばん下に折りたたんで出す。1行目はホームのカードに出す（`getHome` の `thinking.today.previousScoreLine`。行頭の Markdown の印と強調を外す）。

### 10.5 ホームの入口

- 2026-12-13 本人「NEXUS の今の2つあるくるくる内のボタンも1つにまとめようか、エッセンスで」。円形 HUD の Essence と Thinking を「Essence」1つにまとめ、押すと `/thinking`（上の帯の名前も Essence）に入る。HUD は8つ。カードは思考トレの「{種目}・{進み具合}・持ち越し {n}件」と、前の日の採点の1行目。朝の Essence の教材の知らせ（MSG-052）は出さない。
- これまでの Essence の教材（`/essence`、上の帯の名前は「Essence の記録」）は、`/thinking` のいちばん下の「これまでの Essence の記録」から開く。English のボタンは別のまま。

### 10.6 後方互換

- 今までのお題（`sparringRoleMd` が無い）は、今までの回のまま進む。新しい欄は、`essenceMd`・`previousScoreMd` が null、`turns` が空、`timer` が null で返る。IF-020 も `mode` が `classic`、`turns` と `pauses` が空、`countedSeconds` と `sparringSeconds` が null。
- 今の IF-019 は知らない欄を読み捨てるので、sharpen が新しい欄を先に送っても、この変更が入るまでは今までの回として動く（ただし `sparringRoleMd` だけを送り、`adversaryRoleMd`・`judgeRoleMd` を送らないお題は、この変更の前の NEXUS では 400 になる）。
