// 送り手が NEXUS の中の絵を指す画像の URL を、画面で読める道に直す（DD-01 M08）。
// brain-harness は NEXUS の受け口のアドレス（`http://127.0.0.1:48400`）しか知らないので、
// X のブックマーク由来の記事には `http://127.0.0.1:48400/img/news/news_x_bookmark_001.png` を送る。
// 端末のブラウザは 127.0.0.1 の NEXUS を開けないため、ループバックのアドレスで `/img/news/` の下を指す URL は
// 同じオリジンの道（`/img/news/…`）にして読む。ほかの URL はそのまま返す。

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);
// `/img/news/` の直下の絵のファイル名だけ（`..`・`%`・下の階層を含む道は直さない）
const OWN_IMAGE_PATH = /^\/img\/news\/[A-Za-z0-9_-]+\.(svg|png|jpg|webp)$/;

/** 記事の画像の URL を、`<img>` の `src` に入れる値にする */
export function newsImageSrc(imageUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(imageUrl);
  } catch {
    return imageUrl;
  }
  const own =
    (parsed.protocol === "http:" || parsed.protocol === "https:") &&
    LOOPBACK_HOSTS.has(parsed.hostname) &&
    OWN_IMAGE_PATH.test(parsed.pathname) &&
    parsed.search === "" &&
    parsed.hash === "";
  return own ? parsed.pathname : imageUrl;
}
