# NEXUS の開発の決まり

- PR は CI（`.github/workflows/verify.yml`。中身はローカルの `npm ci` + `make verify` と同じ）が通ってからマージする。
- 積み上げのブランチで PR を出すときは、`gh stack`（GitHub の stacked PR）で出す。前のブランチに向けた普通の PR にはしない（そのままマージすると、中身が前のブランチに入るだけで main に入らないため）。
