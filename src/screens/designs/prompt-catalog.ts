// Designs の「頼み方」（SCR-021）に並べる中身。AI に入力する文と、応用するときに残す言葉。
// DB にも API にも置かず、このファイルと `public/img/designs/` の画像だけで持つ。
// 1件足す手順は docs/specs/22-designs.md の「10. 頼み方に1件足す手順」。
// - `prompt` の中の `*…*` は残す言葉、`【…】` は好きに入れ替える所。画面では印にして、コピーする文からは記号を除く。

export const PROMPT_KINDS = ["image", "web", "game", "movie"] as const;
export type PromptKind = (typeof PROMPT_KINDS)[number];

export const PROMPT_KIND_LABELS: Readonly<Record<PromptKind, string>> = {
  image: "画像",
  web: "Web アプリ",
  game: "3D ゲーム",
  movie: "映像",
};

// 文の出どころ
export type PromptSource = "used" | "rebuilt" | "shortened";

export const PROMPT_SOURCE_LABELS: Readonly<Record<PromptSource, string>> = {
  used: "実際に使った文",
  rebuilt: "あとからまとめた文（未確認）",
  shortened: "短くした文（未確認）",
};

export type PromptExample = {
  /** 英小文字と数字とハイフン。ほかの件と重ねない */
  key: string;
  kind: PromptKind;
  /** 名前 */
  name: string;
  /** 呼び方 */
  calledAs: string;
  /** `public/img/designs/` の中のファイルの名前。1枚か2枚 */
  images: readonly string[];
  source: PromptSource;
  prompt: string;
  /** 残す言葉と、その役目 */
  keep: readonly { word: string; role: string }[];
  /** 応用の例 */
  variations: readonly string[];
  /** 実際に使った全文。`prompt` が短くした文のときに付ける。記号は使わない */
  fullText?: { title: string; text: string; note: string };
};

export const PROMPT_EXAMPLES: readonly PromptExample[] = [
  {
    key: "hakoniwa-home",
    kind: "web",
    name: "箱庭のホーム画面",
    calledAs: "アイソメトリックのミニチュア風の Web アプリ",
    images: ["prompt_hakoniwa_day_001.jpg", "prompt_hakoniwa_night_001.jpg"],
    source: "rebuilt",
    prompt: `*ブラウザで開く*【ホーム画面】を作って。
*アイソメトリックの、*【木】*のミニチュア模型*みたいな見た目で。
*模型を触ると*、【ニュース・メモ・よく使うサイト】が開く。
【つまんで並べ替えられて、夜になると明かりがともる】。`,
    keep: [
      { word: "アイソメトリック", role: "斜め上から見下ろす角度になる" },
      { word: "ミニチュア模型", role: "小さな作り物の質感になる" },
      {
        word: "ブラウザで開く／触ると",
        role: "絵ではなく、動く画面になる",
      },
    ],
    variations: [
      "素材を変える: 木 → 粘土、紙、フェルト",
      "中身を変える: 部屋 → お店、街の一角、机の上",
      "使い道を変える: ホーム画面 → 習慣の記録、メニュー表",
    ],
  },
  {
    key: "miniature-image",
    kind: "image",
    name: "模型の絵（1枚の画像）",
    calledAs: "アイソメトリックのミニチュア風イラスト",
    images: ["prompt_desk_day_001.webp", "prompt_desk_night_001.webp"],
    source: "shortened",
    prompt: `*画像を作って*。
【本棚と小さな机】を置いた、【木】*のミニチュア模型*。
*正確なアイソメトリック（平行投影、斜め上30度）*。
*四角い台座の上に、低い壁が2枚立つドールハウス風*。
光は【左上からのやわらかい昼の光】。背景は【白】一色。文字と人物は入れない。`,
    keep: [
      {
        word: "正確なアイソメトリック（平行投影）",
        role: "遠近感のない、そろった角度になる",
      },
      { word: "台座／ドールハウス風", role: "部屋を切り取った形になる" },
      { word: "背景は〇〇一色", role: "切り抜いて使いやすくなる" },
    ],
    variations: [
      "何枚もそろえる: 1枚目の画像を渡し、「同じ模型シリーズとして、中の家具だけ入れ替えて」",
      "夜にする: 画像を渡し、「構図は変えず、光だけ夜にして。ランプをともして」",
    ],
    fullText: {
      title: "この本棚の絵を、実際に作ったときの全文",
      text: `用途：ブラウザのホーム画面に並べる、小さな部屋の模型の素材（正方形1:1、1枚に模型1つ）。
作風：手で作った木の模型を写真に撮ったような、温かく落ち着いた質感。明るいオーク材の厚い正方形の台座（角はわずかに丸い）の上に、左奥と右奥の2枚の低い壁（生成り色の漆喰）が立つドールハウス風の一角。木目と手作りの小さなゆがみが見える。彩度を抑えた色（生成り、蜂蜜色の木、くすんだ緑、くすんだ煉瓦色）。
角度：正確なアイソメトリック（平行投影、斜め上30度）。台座の角が手前中央に来て、ひし形に見える。台座のひし形の幅は画像の幅の約82%。模型全体が画像の中に完全に収まり、四辺に余白がある。
光：左上からのやわらかい昼の光。影は模型の中にだけ落ちる。
背景：マゼンタ #FF00FF の完全な単色で均一。背景に影・反射・グラデーション・床を描かない。
NG：文字、数字、ロゴ、人物、動物、キャラクター、マゼンタやピンクの小物、模型の外の小物、背景への影、透過背景。
主役：壁ぎわの背の高い木の本棚（無地の背表紙の本がぎっしり並ぶ）と、小さな木の机と椅子。机の上に開いた無地の本と小さな灯り。`,
      note: "背景のマゼンタは、あとで切り抜くための色です。そのまま使う絵なら「白」に変えます。",
    },
  },
  {
    key: "komichi-bakery",
    kind: "game",
    name: "こみちのパン屋",
    calledAs: "ブラウザで遊べる 3D ゲーム（絵本風）",
    images: ["prompt_niwa_001.jpg"],
    source: "rebuilt",
    prompt: `*ブラウザで遊べる小さな 3D ゲーム*を作って。
場所は【絵本のような庭】、主人公は【麦わら帽子のハリネズミ】。
【材料を5つ集めてパン屋に届ける】*と終わり*。
雰囲気は【夕方の暖かい光】で、*ミニチュアのように奥と手前がぼける*感じ。`,
    keep: [
      {
        word: "ブラウザで遊べる 3D ゲーム",
        role: "歩き回れる立体の世界になる",
      },
      { word: "〇〇すると終わり", role: "遊びの目的が決まる" },
      { word: "奥と手前がぼける", role: "ミニチュア写真のように見える" },
    ],
    variations: [
      "場所を変える: 庭 → 雪の村、屋上、夜の商店街",
      "目的を変える: 集める → 届ける、探す、育てる",
    ],
  },
  {
    key: "undersea-mountain",
    kind: "game",
    name: "海の中の山",
    calledAs: "ブラウザで遊べる 3D ゲーム（幻想的）",
    images: ["prompt_umi_001.jpg"],
    source: "rebuilt",
    prompt: `*ブラウザで遊べる小さな 3D ゲーム*を作って。
場所は【海の中にそびえる山】、主人公は【小さな潜水士】。
【光のかけらを5つ集めて頂上に着く】*と終わり*。
*非現実的な景色*で、【逆さまの山が浮かび、海の中なのに月と星が見える】。`,
    keep: [
      {
        word: "ブラウザで遊べる 3D ゲーム",
        role: "歩き回れる立体の世界になる",
      },
      {
        word: "非現実的な景色",
        role: "現実にはない組み合わせを入れてよいと伝わる",
      },
      { word: "〇〇すると終わり", role: "遊びの目的が決まる" },
    ],
    variations: [
      "ありえない組み合わせを1つ書く: 雲の上の街、本の中の森、空に流れる川",
    ],
  },
  {
    key: "waterdrop-sea",
    kind: "movie",
    name: "水滴の中の夜の海",
    calledAs: "プロシージャルな 3DCG 映像",
    images: ["prompt_suiteki_start_001.jpg", "prompt_suiteki_sea_001.jpg"],
    source: "rebuilt",
    prompt: `【10秒】*の、プロシージャルな 3DCG 映像*を作って。
【夜の草の水滴に近づく】→【中に海が広がっている】→【最後は水滴に戻る】。
【静かで幻想的】な感じ。*実写っぽく*。【音もつけて】。`,
    keep: [
      {
        word: "プロシージャルな 3DCG 映像",
        role: "動画生成 AI ではなく、計算で描く映像だと伝わる",
      },
      { word: "始まり → 途中 → 終わり", role: "10秒の流れが決まる" },
      { word: "実写っぽく", role: "質感の方向が決まる" },
    ],
    variations: [
      "入口と中身を変える: 水滴と海 → 花と宇宙、窓と雪山",
      "カメラの言葉を足す: 寄る、引く、通り抜ける、回り込む、ワンカット",
    ],
  },
];

export type PromptPart = { type: "keep" | "swap" | "plain"; text: string };

/** 頼み方の文を、残す言葉（`*…*`）、入れ替える所（`【…】`）、ほかの文に分ける */
export function splitPrompt(prompt: string): PromptPart[] {
  return prompt
    .split(/(\*[^*]+\*|【[^】]+】)/)
    .filter((piece) => piece !== "")
    .map((piece) => {
      if (/^\*[^*]+\*$/.test(piece)) {
        return { type: "keep", text: piece.slice(1, -1) };
      }
      if (/^【[^】]+】$/.test(piece)) {
        return { type: "swap", text: piece.slice(1, -1) };
      }
      return { type: "plain", text: piece };
    });
}

/** コピーする文。印の記号を除く */
export function plainPrompt(prompt: string): string {
  return splitPrompt(prompt)
    .map((part) => part.text)
    .join("");
}
