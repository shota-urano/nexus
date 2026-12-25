---
status: draft
範囲: チャットからの書き残し（/memo・/kura。前の名前の /try・/neta も受ける。FN-043）、brain-harness が読む口（IF-013。FN-044）、AI チャットの画面の書き残し（SCR-006）。CR-031、CR-049
---

# 16. チャットからの書き残し 仕様

**親**: [`00-overview.md`](./00-overview.md) ｜ **担当**: Backend、Frontend ｜ **範囲**: チャットからの書き残し（/memo・/kura。前の名前の /try・/neta も受ける。FN-043）、brain-harness が読む口（IF-013。FN-044）、AI チャットの画面の書き残し（SCR-006）。CR-031、CR-049

設計の正本は `docs/upstream/` の上流工程の書類である。この仕様書は、DD-11 実装単位一覧が書き出した実装への引き渡しで、設計の中身を書き写さず、書類と節で指す。CR-031（2026-11-29 RD-01 SH01 が承認）で足した。

## 1. 目的

本人が NEXUS で読んでいる途中に、AI チャットで `/memo`・`/kura`（前の名前の `/try`・`/neta` も受ける。CR-049）から書いて送ると、AI に渡さずに書き残しとして残し（REQ-042）、brain-harness が取りに来て本人の知見のリポジトリに書き足せるようにする（REQ-043）。チャットの AI に書き込みの道具は渡さない（NFR-016）。

## 2. 入出力

入力: 端末の書き残し（`PostCaptureBody`）、brain-harness の受け取り（`captureIds`）。出力: DD-04 `postCapture`、`listCapturesForSender`、`markCapturesTaken` の応答と、AI チャットの「残した」の行。

## 3. 処理詳細

- DD-02 FN-043、FN-044、FN-015（コマンドで始まる質問を断る。FN-043 手順 6）。
- 内容の写しは 3章 P07 手順 3 の種類ごとの組み立て（M14）を使う。
- 画面の見た目: BD-03 SCR-006（O05 コマンドの候補、O06 残した、A08、A09）。撮った画像を本人が見て確かめる。

## 4. 設定値・確定値

- コマンドは文の先頭の空白の後の `/memo`、`/kura`、`/try`、`/neta` で、その後が空白か文の終わり（M10）。
- 候補に出すのは `/kura` と `/memo` だけ。`/try` と `/neta` は `/kura` にまとめたので候補に出さないが、打たれたら今までどおりその種類で残す。過去の書き残しは変えない（CR-049）。
- `/kura` は `/try`・`/neta` と同じく、内容を開いていなくても残せる。メモの続きは作らない（CR-049）。
- 本人の文は 4,000 文字まで。内容の写しは 20,000 文字で切る。一度に渡すのは100件まで。受け取りの本文は 16 KiB まで。
- `/memo` は内容を開いているとき（会話に対象があるとき）だけ（Q-112 の答え）。書き残しは会話に入れない（Q-113）。`/neta` の画像は扱わない（Q-114）。`/` でコマンドの候補を出す（Q-115）。渡した後も消さない（Q-116）。
- 配信元 brain-capture の鍵は IF-013 だけに使える。鍵は本人が FN-024（`sender-key issue brain-capture`）で作る。

## 5. インターフェース

DD-04 `postCapture`、`listCapturesForSender`、`markCapturesTaken`（`docs/api/openapi.yaml`）。`postQuestion` は書き残しのコマンドで始まる文を 400 で断る。

## 6. エラー処理

MSG-019、MSG-032〜MSG-034、MSG-054〜MSG-056（BD-09 1.1）。DD-06 E01〜E05、E07、E08、E16。

## 7. スコープ外

brain-harness が取りに来て、`/memo` を `memo/` に、`/kura`・`/try`・`/neta` を蔵（`~/projects/kura`）に入れ、受け取りを返す処理（brain-harness の側の作業）。鍵の発行（本人の作業）。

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
- [x] [Backend] マイグレーション `0016-capture-kura.sql`（`capture` の種類に kura。番号、最後の番号、`memo_followup` の参照、索引を引き継ぐ）と、M10 の `/kura` の読み分け、`docs/api/openapi.yaml`（FN-043、FN-044、FN-015、DD-03、BD-06 IF-013、CR-049）
  - 受け入れ基準: DD-10 TC236、TC237 が通る
- [x] [Frontend] コマンドの候補を `/kura` と `/memo` だけにし、`/kura` の「残した（/kura・蔵）」を出す（BD-03 SCR-006、CR-049）
  - 受け入れ基準: DD-10 TC170 が通る; 幅 390 と 1280 で撮った画面（`prototype/shots/cr049-*`）を本人が見る
- [ ] [人間] 10章の順で brain-harness と NEXUS を本番に入れ、`/kura` が蔵に入ることを確かめる（CR-049）

## 10. `/kura` を本番に入れる手順（CR-049）

OP02 の手順に、順番と番号の引き継ぎを足したもの。**brain-harness を先に、NEXUS を後に入れる。** 今の brain-harness は `/kura` を「知らない種類」として失敗にするため。逆の順で入れても書き残しは消えない。失敗の知らせが1回出て、`/kura` は渡していないまま残り、brain-harness を入れた後の回に蔵へ入る（2026-12-25 に偽の環境で確かめた）。

3時（バックアップ）と、5時から7時（配信の受け取りと研究の定期実行）は避ける。

### 10.1 brain-harness（止まる時間は無い）

`bin/nexus-capture.py` は launchd が5分ごとに `~/projects/brain-harness` から直に動かすので、main に取り込めば次の回から新しくなる。1行目で出た版を控えておく。

```sh
cd ~/projects/brain-harness
git rev-parse HEAD
git merge --no-ff shota-urano/capture-kura
python3 -m unittest tests.test_nexus_capture
```

5分たってから `tail -n 3 ~/Library/Logs/brain-harness-capture.log` を見て、次の回が ✅ であることを確かめる。

戻すとき: NEXUS を先に戻し（10.3）、`git revert -m 1 <取り込みのコミット>` を打つ。NEXUS に渡していない `/kura` が残っていても、消えずに待つ。

### 10.2 NEXUS（止まる時間は1分ほどの見込み）

build は Mac mini で約8秒、移行は本物の DB の写し（約77 MB）で0.01秒だった。残りは止める、控えを取る、起動する時間の見込みで、本番では測っていない。

PR を main にマージしてから、下の3つを順に、同じターミナルで打つ。`( … )` の中は、どれかが失敗したらそこで止まる。

準備。出た版と `C` の値を控えておく（10.3 で使う）。最後の行が何かを出したら、依存が変わっているので、3つ目の `npm run build` の前に `npm ci` を足す。

```sh
cd ~/apps/nexus
export PATH=/opt/homebrew/opt/node@24/bin:$PATH
D="$HOME/Library/Application Support/nexus"
C="/Volumes/NEXUSBACKUP/nexus-backup/nexus-pre-0016-$(date +%Y%m%d-%H%M%S).db"
git rev-parse HEAD; echo "$C"
git fetch && git diff --stat HEAD origin/main -- package-lock.json
```

止めて、控えを取る。止めた後に取るので、取りこぼしが無い。`ok`、`15`、書き残しの件数と最後の番号が出る。最後に「控えを取れた」と出なければ先へ進まず、3つ目の `launchctl bootstrap` の2行で今の版を起動し直す。

```sh
launchctl bootout gui/$(id -u)/jp.uslab.nexus.runner
launchctl bootout gui/$(id -u)/jp.uslab.nexus.web
( set -e; umask 077
  sqlite3 "$D/nexus.db" ".backup '$C'"
  test "$(sqlite3 "$C" 'PRAGMA integrity_check;')" = ok
  sqlite3 "$C" "SELECT 'ok'; SELECT MAX(version) FROM schema_migration; SELECT COUNT(*), MAX(capture_id) FROM capture;"
  echo 控えを取れた )
```

新しい版にして起動する。Web サーバの起動で移行が当たる。

```sh
( set -e
  git checkout main
  git pull --ff-only
  npm run build
  launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/jp.uslab.nexus.web.plist
  curl --retry 20 --retry-delay 1 --retry-all-errors -fsS http://127.0.0.1:48400/api/health
  launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/jp.uslab.nexus.runner.plist
  sqlite3 "$D/nexus.db" 'SELECT MAX(version) FROM schema_migration; SELECT COUNT(*), MAX(capture_id) FROM capture; PRAGMA foreign_key_check;' )
```

最後に `16` と、控えと同じ件数と番号が出て、その後に何も出なければよい。端末で `/` を打って候補が2つ出ること、`/kura` で1件送って次の回（5分以内）に蔵へ入ることを確かめる。

### 10.3 NEXUS を戻す

移行が途中で失敗したときは、0016 の変更は全部戻り、DB は 15 のままになる。下の1つ目と3つ目だけでよい。

移行が済んだ後は、前の版の AI Runner と定期ジョブが番号の違い（E17）で止まるので、コードと DB を両方戻す。控えを取った後に NEXUS に入ったデータ（配信、会話、書き残し）は、戻した DB には無い。使い始めてから時間がたっていれば、戻さずに直した版を入れるほうがよい（0016 は種類を1つ足すだけで、今までの書き残しに影響しない）。

1つ目。止めて、コードを戻す。先に `OLD` と `C` に、10.2 で控えた値を入れる。

```sh
cd ~/apps/nexus
export PATH=/opt/homebrew/opt/node@24/bin:$PATH
D="$HOME/Library/Application Support/nexus"
OLD='控えておいた版'
C='控えのファイル'
launchctl bootout gui/$(id -u)/jp.uslab.nexus.runner
launchctl bootout gui/$(id -u)/jp.uslab.nexus.web
git checkout "$OLD" && npm run build
```

2つ目。DB を戻す（`schema_migration` が 16 のときだけ）。控えを確かめて番号を引き継いでから、今の DB と入れ替える。まだ渡していない書き残しは戻すと消えるので、最初に一覧で出す（控えておいて、後で送り直す）。「DB を戻した」と出なければ、3つ目へ進まない。

```sh
( set -e; umask 077
  test -s "$C"
  sqlite3 "$D/nexus.db" "SELECT capture_id, kind, body_text FROM capture WHERE taken_at IS NULL;"
  SEQ=$(sqlite3 "$D/nexus.db" "SELECT seq FROM sqlite_sequence WHERE name='capture';")
  test -n "$SEQ"
  cp "$C" "$D/nexus.db.restore"
  sqlite3 "$D/nexus.db.restore" "UPDATE sqlite_sequence SET seq=max(seq,$SEQ) WHERE name='capture';"
  test "$(sqlite3 "$D/nexus.db.restore" "SELECT seq FROM sqlite_sequence WHERE name='capture';")" = "$SEQ"
  test "$(sqlite3 "$D/nexus.db.restore" 'PRAGMA integrity_check;')" = ok
  sqlite3 "$D/nexus.db.restore" 'PRAGMA wal_checkpoint(TRUNCATE);'
  B="$D/broken-$(date +%Y%m%d-%H%M%S)"
  mkdir "$B"
  for f in nexus.db nexus.db-wal nexus.db-shm; do if [ -e "$D/$f" ]; then mv "$D/$f" "$B/"; fi; done
  rm -f "$D/nexus.db.restore-wal" "$D/nexus.db.restore-shm"
  mv "$D/nexus.db.restore" "$D/nexus.db"
  echo DB を戻した )
```

3つ目。起動する。

```sh
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/jp.uslab.nexus.web.plist
curl --retry 20 --retry-delay 1 --retry-all-errors -fsS http://127.0.0.1:48400/api/health
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/jp.uslab.nexus.runner.plist
```

`capture` の最後の番号を引き継ぐのは、蔵と `memo/` が `NEXUS#番号` で「もう入れた物」を見分けるため。引き継がないと、戻した後の新しい書き残しが前の番号と重なり、蔵に入らないまま受け取り済みになる。

控えを取ってから端末や鍵を取り消していなければ、OP07 の手順 5（端末と鍵を全て消す）は要らない。`broken-…` は、要らないことを確かめてから本人が消す。
