---
status: draft
範囲: チャットからの書き残し（/memo・/kura。前の名前の /try・/neta も受ける。FN-043）、brain-harness と蔵が読む口（IF-013。FN-044）、AI チャットの画面の書き残し（SCR-006）、記事を蔵に入れるアイコン（FN-072、FN-073、IF-024。11章）。CR-031、CR-049、CR-050
---

# 16. チャットからの書き残し 仕様

**親**: [`00-overview.md`](./00-overview.md) ｜ **担当**: Backend、Frontend ｜ **範囲**: チャットからの書き残し（/memo・/kura。前の名前の /try・/neta も受ける。FN-043）、brain-harness と蔵が読む口（IF-013。FN-044）、AI チャットの画面の書き残し（SCR-006）、記事を蔵に入れるアイコン（FN-072、FN-073、IF-024。11章）。CR-031、CR-049、CR-050

設計の正本は `docs/upstream/` の上流工程の書類である。この仕様書は、DD-11 実装単位一覧が書き出した実装への引き渡しで、設計の中身を書き写さず、書類と節で指す。CR-031（2026-11-29 RD-01 SH01 が承認）で足した。

## 1. 目的

本人が NEXUS で読んでいる途中に、AI チャットで `/memo`・`/kura`（前の名前の `/try`・`/neta` も受ける。CR-049）から書いて送ると、AI に渡さずに書き残しとして残し（REQ-042）、`/memo` は brain-harness が、ほかは蔵（`~/projects/kura`）が取りに来て、それぞれの置き場に書き足せるようにする（REQ-043。渡す先の分け方は CR-049）。チャットの AI に書き込みの道具は渡さない（NFR-016）。

## 2. 入出力

入力: 端末の書き残し（`PostCaptureBody`）、brain-harness と蔵の受け取り（`captureIds`）。出力: DD-04 `postCapture`、`listCapturesForSender`、`markCapturesTaken` の応答と、AI チャットの「残した」の行。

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
- 渡す先は配信元ごとに種類で分ける（CR-049）。読むのも受け取りを返すのも、自分の受け持ちだけ。受け持ちでない番号を返されても、変えず、数えない。

  | 配信元 | 受け持つ種類 | 使える連携 |
  |---|---|---|
  | brain-capture（brain-harness） | memo | IF-013、IF-014、IF-015 |
  | kura-capture（蔵） | kura、try、neta | IF-013、IF-015（蔵に入れられなかったときの知らせを送る）、IF-024（記事のアイコンから入れた物。CR-050） |

- 鍵は本人が FN-024（`sender-key issue <配信元>`）で作る。

## 5. インターフェース

DD-04 `postCapture`、`listCapturesForSender`、`markCapturesTaken`（`docs/api/openapi.yaml`）。`postQuestion` は書き残しのコマンドで始まる文を 400 で断る。

## 6. エラー処理

MSG-019、MSG-032〜MSG-034、MSG-054〜MSG-056（BD-09 1.1）。DD-06 E01〜E05、E07、E08、E16。

## 7. スコープ外

取りに来て書き足し、受け取りを返す処理。`/memo` を `memo/` に入れるのは brain-harness の側、`/kura`・`/try`・`/neta` を蔵に入れるのは蔵の側（`~/projects/kura` の `bin/kura-nexus`）の作業。鍵の発行（本人の作業）。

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
- [x] [Backend] 書き残しを渡す先を配信元ごとに種類で分け、配信元 kura-capture（IF-013 と IF-015 だけ）を足す。`0016-capture-kura.sql` で `sender_key` と `notice` の検査制約にも足す（FN-044、FN-049、DD-01 M12・M37・M39、DD-03、BD-06 IF-013・IF-015、CR-049）
  - 受け入れ基準: DD-10 TC168、TC237、TC238 が通る
- [x] [Backend] マイグレーション `0017-kura-keep.sql`、M37 の `keeps.ts`、入口 `getKuraKeep`・`putKuraKeep`・`addKuraKeepNote`・`listKuraKeepsForSender`・`markKuraKeepsTaken`、kura-capture の IF-024、`docs/api/openapi.yaml`（FN-072、FN-073、BD-06 IF-024、DD-03、CR-050）
  - 受け入れ基準: DD-10 TC239、TC240 が通る
- [x] [Frontend] 記事の詳細と課題の週報に、蔵に入れるアイコンと一言の欄（M49）を置く（BD-03 SCR-003-A09〜A11、SCR-011-A09、CR-050）
  - 受け入れ基準: DD-10 TC241 が通る; 幅 390、820、1280 で撮った画面（`prototype/shots/cr050-*`）を本人が見る
- [ ] [人間] 10章の順で NEXUS、鍵、蔵の取り込みを本番に入れ、`/kura` と記事のアイコンから蔵に入ることを確かめる（CR-049、CR-050）

## 10. `/kura` と記事のアイコンを本番に入れる手順（CR-049、CR-050）

順番は、控え、NEXUS の入れ替え、鍵、蔵の取り込み（launchd）、`/kura` を1件送り、記事のアイコンを1件押して確かめる、の5つ。CR-049 と CR-050 は一緒に入れる（鍵も launchd も1つで足りる）。brain-harness は変えない。

- **途中で送った `/kura`・`/try`・`/neta` と、押したアイコンは失われない。** NEXUS を入れ替えた後は蔵の鍵にだけ渡すので、鍵を置いて蔵の取り込みが動くまで、NEXUS に「渡していない」まま残る。急がなくてよい。
- **2回入らない。** 蔵は `NEXUS#番号` で見分ける。入れ替えの前に brain-harness が蔵に入れた分も同じ番号なので、重ならない。
- `/memo` は今までどおり brain-harness に渡る。

3時（バックアップ）と、5時から7時（配信の受け取りと研究の定期実行）は避ける。`( … )` の中は、どれかが失敗したらそこで止まる。

### 10.1 控えを取り、NEXUS を入れ替える（止まる時間は1分ほどの見込み）

build は Mac mini で約8秒、0016 の移行は本物の DB の写し（約77 MB）で0.01秒だった。0017 は空の表を2つ作るだけで、本物の写しでは測っていない。残りは止める、控えを取る、起動する時間の見込みで、本番では測っていない。

PR を main にマージしてから、下の3つを順に、同じターミナルで打つ。

準備。出た版と `C` の値を控えておく（10.5 で使う）。最後の行が何かを出したら、依存が変わっているので、3つ目の `npm run build` の前に `npm ci` を足す。

```sh
cd ~/apps/nexus
export PATH=/opt/homebrew/opt/node@24/bin:$PATH
D="$HOME/Library/Application Support/nexus"
C="/Volumes/NEXUSBACKUP/nexus-backup/nexus-pre-0017-$(date +%Y%m%d-%H%M%S).db"
git rev-parse HEAD; echo "$C"
git fetch && git diff --stat HEAD origin/main -- package-lock.json
```

止めて、控えを取る。止めた後に取るので、取りこぼしが無い。`ok`、`15`、書き残しの件数と最後の番号が出る。「まだ動いている」と出たら、NEXUS が止まっていない（DB を開いたまま）ので、そこで止まる。`launchctl print gui/$(id -u)/jp.uslab.nexus.web` で様子を見て、止めてからやり直す。最後に「控えを取れた」と出なければ先へ進まず、3つ目の `launchctl bootstrap` の2行で今の版を起動し直す。

```sh
launchctl bootout gui/$(id -u)/jp.uslab.nexus.runner
launchctl bootout gui/$(id -u)/jp.uslab.nexus.web
( set -e; umask 077
  n=0; while lsof "$D/nexus.db" >/dev/null 2>&1; do n=$((n+1)); test $n -lt 20 || { echo まだ動いている; exit 1; }; sleep 1; done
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

最後に `17` と、控えと同じ件数と番号が出て、その後に何も出なければよい。端末で `/` を打って候補が2つ出ることと、記事を開いて上の帯に蔵のアイコンが出ることも確かめる。

### 10.2 鍵を作って置く（本人が1回だけ）

蔵の取り込み用の鍵を作り、画面に出さずに、蔵だけが読むファイルへ直に入れる。値を写したり、貼ったりする所は無い。

```sh
cd ~/apps/nexus
( set -e; umask 077
  export PATH=/opt/homebrew/opt/node@24/bin:$PATH
  K="$HOME/Library/Application Support/kura/nexus"
  mkdir -p "$K"; chmod 700 "$K"
  set -a; . "$HOME/Library/Application Support/nexus/env"; set +a
  node src/cli/main.ts sender-key issue kura-capture > "$K/key.new"
  test -s "$K/key.new"
  mv "$K/key.new" "$K/key"
  ls -l "$K/key"
  echo 鍵を置いた )
```

`-rw-------` と「鍵を置いた」が出ればよい。もう一度打つと、前の鍵は使えなくなり、新しい鍵に替わる。

### 10.3 蔵の取り込みを入れる

蔵のブランチを main に取り込む（`/kura` の分の `shota-urano/nexus-capture` も入っている）。launchd は `~/projects/kura` から直に動かす。

```sh
cd ~/projects/kura
git rev-parse HEAD
git merge --no-ff shota-urano/nexus-article-keep
```

先に、launchd から Google ドライブの置き場に書けるかを1回だけ確かめる。試しのファイルを1つ書いて消すだけで、書き残しは受け取らない。

```sh
cp launchd/jp.uslab.kura.nexus-check.plist ~/Library/LaunchAgents/
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/jp.uslab.kura.nexus-check.plist
sleep 25; cat ~/Library/Logs/kura-nexus-check.log
```

- ✅ が3つ（原本の置き場、鍵、NEXUS）出れば、次へ進む。
- 「python3 がファイルにアクセスしようとしています」のような確かめの窓が出たら「許可」を押し、`launchctl kickstart gui/$(id -u)/jp.uslab.kura.nexus-check` でもう一度動かして、ログの最後を見る。
- 窓が出ずに「原本の置き場を読み書きできません（Operation not permitted）」と出たら、システム設定の「プライバシーとセキュリティ」の「ファイルとフォルダ」で、python3 の Google ドライブを許可する。項目が無ければ「フルディスクアクセス」に `/opt/homebrew/bin/python3` の実体（`readlink -f /opt/homebrew/bin/python3` で出る）を足す。範囲が広い許可なので、先に「ファイルとフォルダ」を見る。
- ターミナルから動かして ✅ が出ても、確かめたことにならない。権限は、動かす元のアプリごとに別である。
- Homebrew の Python の版が上がると実体の場所が変わり、許可をもう一度求められることがある。そのときは蔵に入らず、NEXUS に「⚠️ NEXUS の書き残しを蔵に入れられない」と届く。書き残しは NEXUS に残る。

確かめの分を外して、5分ごとの分を入れる。

```sh
launchctl bootout gui/$(id -u)/jp.uslab.kura.nexus-check
rm ~/Library/LaunchAgents/jp.uslab.kura.nexus-check.plist
cp launchd/jp.uslab.kura.nexus.plist ~/Library/LaunchAgents/
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/jp.uslab.kura.nexus.plist
sleep 25; tail -n 5 ~/Library/Logs/kura-nexus.log
```

入れるとすぐに1回動く。「kura-nexus ✅」が出ればよい。10.1 の後に送った分と押した分があれば、この回で入る。

### 10.4 `/kura` を1件送り、アイコンを1件押して確かめる

端末の AI チャットで `/kura 本番の確かめ` を送り、5分待つか、下で1回動かす。

```sh
launchctl kickstart gui/$(id -u)/jp.uslab.kura.nexus
sleep 10; tail -n 3 ~/Library/Logs/kura-nexus.log
~/projects/kura/bin/kura list --limit 1
```

「蔵に入れた」と出て、`本番の確かめ` が一覧に出ればよい。次の回の「書き残し=0/0」で、2回入らないことも分かる。`tail -n 2 ~/Library/Logs/brain-harness-capture.log` が ✅ のままであることも見る。

続けて、端末で記事を1つ開き、蔵のアイコンを押して、一言を1つ送る。上の3行をもう一度打つ。`NEXUSの記事#…: 蔵に入れた` と出て、記事の題が一覧に出ればよい。同じ URL の物が前から蔵にあれば、新しい1件はできず、その物に一言が足される。翌朝の取り込みの後に `~/projects/kura/bin/kura show <出た番号>` を打ち、元の記事の全文が残ったことも見る。

### 10.5 戻す

**蔵の取り込みだけを止める**（ふつうはこれで足りる）。書き残しと押したアイコンは NEXUS にたまり、また入れれば続きから入る。消えない。

```sh
launchctl bootout gui/$(id -u)/jp.uslab.kura.nexus
rm ~/Library/LaunchAgents/jp.uslab.kura.nexus.plist
```

鍵が漏れたと思ったら、10.2 をもう一度打つ（前の鍵が使えなくなる）。蔵のコードを戻すときは、止めた後に `git revert -m 1 <取り込みのコミット>` を打つ。

**NEXUS も戻す。** 先に上の2行で蔵の取り込みを止める。戻した NEXUS は蔵の鍵を知らず、`/try` と `/neta` は前のとおり brain-harness が受け取って蔵に入れる（同じ番号なので重ならない）。`/kura` と記事のアイコンは使えなくなる（もう蔵に入った物は残る）。入れ直すときは 10.1 から全部やり直す（戻した DB に蔵の鍵は無いので、10.2 も要る）。

移行は1つずつ当たり、失敗した分だけが戻る。まず `sqlite3 "$D/nexus.db" "SELECT MAX(version) FROM schema_migration;"` を見る。`15` なら DB は元のままなので、下の1つ目と3つ目だけでよい。`16` なら 0016 だけが当たっているので、3つとも打つ。

移行が済んだ後は、前の版の AI Runner と定期ジョブが番号の違い（E17）で止まるので、コードと DB を両方戻す。控えを取った後に NEXUS に入ったデータ（配信、会話、書き残し）は、戻した DB には無い。使い始めてから時間がたっていれば、戻さずに直した版を入れるほうがよい（0016 は種類と配信元を1つずつ、0017 は新しい表を2つ足すだけで、今までの書き残しに影響しない）。

1つ目。止めて、コードを戻す。先に `OLD` と `C` に、10.1 で控えた値を入れる。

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

2つ目。DB を戻す（`schema_migration` が 16 か 17 のときだけ）。控えを確かめて番号を引き継いでから、今の DB と入れ替える。まだ渡していない書き残しと、記事のアイコンの印と一言は、戻すと消えるので、最初に一覧で出す（控えておいて、後で送り直す）。アイコンの一覧は、17 のときだけ出る。NEXUS が止まっていなければ「まだ動いている」と出て、何も変えずに止まる。「DB を戻した」と出なければ、3つ目へ進まない。

```sh
( set -e; umask 077
  n=0; while lsof "$D/nexus.db" >/dev/null 2>&1; do n=$((n+1)); test $n -lt 20 || { echo まだ動いている; exit 1; }; sleep 1; done
  test -s "$C"
  sqlite3 "$D/nexus.db" "SELECT capture_id, kind, body_text FROM capture WHERE taken_at IS NULL;"
  if [ "$(sqlite3 "$D/nexus.db" 'SELECT MAX(version) FROM schema_migration;')" = 17 ]; then
    sqlite3 "$D/nexus.db" "SELECT k.content_id, json_extract(k.content_copy_json,'\$.title'), k.is_kept, n.body_text FROM kura_keep k LEFT JOIN kura_keep_note n USING (content_id);"
  fi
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

記事のアイコンの分は、蔵が乱数の名前で見分けるので、番号の引き継ぎは要らない。戻した後に同じ記事をもう一度押しても、元の URL が同じなら蔵では1件のままになる。URL の無い週報だけは、2件目になる。

## 11. 記事を蔵に入れるアイコン（CR-050）

記事を読んでいて気になったときに、打たずに押すだけで蔵に入れる。AI は使わない。AI チャットの `/kura` はそのまま残す（一言だけでも、記事を開いていなくても使えるため）。

### 11.1 置く所

| 内容 | 置くか | 理由 |
|---|---|---|
| ニュースの記事（SCR-003。`news`） | 置く | 1件ずつ開いて読む記事で、元の URL がある |
| 調査の週報（SCR-011。`research`） | 置く | 1週分ずつ開いて読む記事。元の URL は無いので、NEXUS の内容の写しを蔵の資料にする |
| 英語、Essence | 置かない | 学ぶための教材と問題で、記事ではない |
| 知らせ | 置かない | 仕組みの失敗や警告の連絡で、蔵の失敗の知らせも来る |
| Books | 置かない | 1か月分の本の一覧で、1件ずつ開く画面が無い |
| 思考トレ、単語帳、Designs | 置かない | 記事ではない |

置く種類は `src/contracts/kura-keep.ts` の `KURA_KEEP_KINDS` で決まり、ほかの種類は API も断る。

### 11.2 動き

- 押した瞬間に色が付き、画面の下に「蔵に入れました」と一言の欄（薄い文字「どこが気になった？」）が出る。確認の面は出さない。触らなければ6秒で消え、欄に触っている間と書いた文がある間は消えない。
- 色が付いた物を押すと、入れ直さずに欄が開く。前の一言が見え、後から足すことと、取り消すことができる。
- 色は NEXUS の DB から読むので、開き直しても、ほかの端末でも付いている。
- 失敗したら色を戻し、MSG-084〜MSG-086 を出す。書いた一言は欄に残す。

### 11.3 蔵に渡す形

- 書き残し（1回の出来事）と違い、記事1つにつき1行で今の姿を持ち、変わったら渡す（DD-02 FN-073）。だから何度押しても1件で、取り消しも一言の追加も同じ1件に届く。
- 蔵は `NEXUSの記事#<16文字の名前>` で見分ける。元の URL の無い物も、これで重ならない。
- 蔵には、題、元の URL、内容の写し（本文）、一言（書いたとおり）が、種類「情報」、タグ「未整理」で入る。URL のある物は、毎朝の `kura-wiki sync` が元の記事の全文と画像を残す対象になる。
- 前から蔵に同じ URL の物があれば、新しく作らず、一言だけを書き足す。

### 11.4 取り消し

- 蔵が取りに来る前なら、渡さない。
- 取りに来た後なら、蔵で状態を「やめた」にする（消さない）。入れ直すと、前の状態に戻す。
- アイコンより前から蔵にあった物と、本人が蔵で状態を決めた物は、状態を変えない。
- 一言は NEXUS に残り、入れ直すとまた渡る。
