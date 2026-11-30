---
status: draft
範囲: 思考トレ（sharpen のお題の受け取り IF-019。FN-060）、Thinking の画面と答えの確定（SCR-020。FN-061）、反論と評価の AI の実行（FN-062）、弱点1行（FN-063）、sharpen が記録を読む口（IF-020。FN-064）、ホームの HUD の Thinking とカード（SCR-001）。CR-038
---

# 21. Thinking（思考トレ） 仕様

**親**: [`00-overview.md`](./00-overview.md) ｜ **担当**: Backend、Frontend ｜ **範囲**: 思考トレ（sharpen のお題の受け取り IF-019。FN-060）、Thinking の画面と答えの確定（SCR-020。FN-061）、反論と評価の AI の実行（FN-062）、弱点1行（FN-063）、sharpen が記録を読む口（IF-020。FN-064）、ホームの HUD の Thinking とカード（SCR-001）。CR-038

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
- 終えていないお題は持ち越して、今日のお題と並べて出す（Q-150、Q-153）。土日はお題が無い（Q-144）。ホームのカードは「{種目}・{進み具合}・持ち越し {n}件」、土日でお題が無ければ「今日はお休み」か「持ち越し {n}件」だけ（Q-151、Q-154）。
- 所要時間は初めて開いた時刻から弱点1行の確定まで（分。Q-152、Q-155）。
- 同じ日付のお題は v1 の確定の前だけ置き換える（RD-03 R59）。
- チャットの入口を置かず、Explore の検索の対象にしない（Q-145）。

## 5. インターフェース

DD-04 `listThinking`、`getThinking`、`openThinking`、`putThinkingAnswer`、`putThinkingWeakness`、`retryThinkingRun`、`postThinkingTopic`、`getThinkingRecordForSender` と、`getHome` の `thinking`（`docs/api/openapi.yaml`）。BD-06 IF-004（目的 adversary、judge）。

## 6. エラー処理

MSG-003、MSG-019、MSG-032〜MSG-034、MSG-072〜MSG-077（BD-09 1.1）。DD-06 E01〜E06、E08〜E13、E16。

## 7. スコープ外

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
