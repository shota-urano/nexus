// MSG の一覧（BD-09 1章）。文言は BD-09 を正とし、ここに写す。
// 1.1 は本人が画面で読むもの、1.2 は本人がログ、コマンドの出力、配信元の報告で読むもの。

export type MessageKind = "info" | "warning" | "error" | "confirm";

export const MESSAGES = {
  "MSG-001": { kind: "info", text: "{日付} の記事はありません。" },
  "MSG-002": { kind: "error", text: "記事が見つかりません。" },
  "MSG-003": {
    kind: "error",
    text: "{操作}できませんでした。もう一度押してください。",
  },
  "MSG-004": { kind: "info", text: "英語の教材はまだ届いていません。" },
  "MSG-005": {
    kind: "error",
    text: "○△× が付いていない問題があります。全ての問題に付けてから完了してください。",
  },
  "MSG-006": {
    kind: "confirm",
    text: "前の答えを、今回の答えで置き換えます。置き換えますか。",
  },
  "MSG-007": {
    kind: "error",
    text: "答えを残せませんでした。答えはこの画面に残っています。もう一度「完了」を押してください。",
  },
  "MSG-008": { kind: "info", text: "新着も未読もありません。" },
  "MSG-009": {
    kind: "info",
    text: "「{検索の言葉}」に当たる内容はありません。",
  },
  "MSG-010": { kind: "info", text: "保存した内容はありません。" },
  "MSG-011": {
    kind: "info",
    text: "質問の対象が見つからないため、対象の無い会話として開きました。",
  },
  "MSG-012": {
    kind: "error",
    text: "応答を作れませんでした。送り直すか、やめるかを選んでください。",
  },
  "MSG-013": {
    kind: "error",
    text: "今は AI に質問できません。質問は残してあります。後で送り直してください。",
  },
  "MSG-014": { kind: "info", text: "応答を止めました。" },
  "MSG-015": { kind: "warning", text: "今朝のニュースがまだ届いていません。" },
  "MSG-016": {
    kind: "warning",
    text: "今朝の英語の教材がまだ届いていません。",
  },
  "MSG-017": {
    kind: "warning",
    text: "この24時間に失敗した AI の実行があります。",
  },
  "MSG-018": {
    kind: "error",
    text: "NEXUS につながりません。Tailscale につながっているかを確かめてください。",
  },
  "MSG-019": {
    kind: "error",
    text: "内容を読み込めませんでした。もう一度開いてください。",
  },
  "MSG-020": {
    kind: "error",
    text: "この端末は NEXUS に登録されていません。Mac mini で登録の URL を出し、この端末で開いてください。",
  },
  "MSG-021": {
    kind: "error",
    text: "この登録の URL は使えません。Mac mini で新しい登録の URL を出してください。",
  },
  "MSG-031": {
    kind: "info",
    text: "{配信元} から {件数} 件を受け取りました。",
  },
  "MSG-032": { kind: "error", text: "鍵が正しくないため、受け取れません。" },
  "MSG-033": {
    kind: "error",
    text: "{項目} の形が正しくないため、受け取れません。",
  },
  "MSG-034": {
    kind: "error",
    text: "大きさが上限を超えているため、受け取れません。",
  },
  "MSG-035": { kind: "info", text: "{日付} の答えはまだありません。" },
  "MSG-036": { kind: "error", text: "{日付} の英語のセットはありません。" },
  "MSG-037": {
    kind: "error",
    text: "記事の関係を判定できませんでした（{理由}）。記事は関係をつながずに残しました。",
  },
  "MSG-038": { kind: "info", text: "バックアップを取りました（{置き場所}）。" },
  "MSG-039": {
    kind: "error",
    text: "バックアップを取れませんでした（{理由}）。別のディスクがつながっているかを確かめてください。",
  },
  "MSG-040": {
    kind: "info",
    text: "1年を過ぎた AI の実行の記録を {件数1} 件、受け取りの記録を {件数2} 件消しました。",
  },
  "MSG-041": { kind: "error", text: "古い記録を消せませんでした（{理由}）。" },
  "MSG-042": {
    kind: "error",
    text: "「{端末の名前}」という端末は登録されていません。",
  },
  "MSG-043": {
    kind: "error",
    text: "「{端末の名前}」という端末はもう登録されています。先に取り消してください。",
  },
  "MSG-044": {
    kind: "error",
    text: "「{配信元}」という配信元はありません。使える配信元は {配信元の一覧} です。",
  },
  "MSG-045": {
    kind: "error",
    text: "記事を残せませんでした（{理由}）。この送信の記事は1件も残していません。送り直してください。",
  },
  // MSG-046〜MSG-050 は調査の週報（CR-020）。
  "MSG-046": {
    kind: "error",
    text: "週報を残せませんでした（{理由}）。この週報は残していません。送り直してください。",
  },
  "MSG-047": { kind: "info", text: "調査の週報はまだ届いていません。" },
  "MSG-048": { kind: "error", text: "週報が見つかりません。" },
  "MSG-049": {
    kind: "error",
    text: "週報を送りませんでした。{項目} の形が正しくありません。",
  },
  "MSG-050": {
    kind: "error",
    text: "NEXUS に送れませんでした（{理由}）。NEXUS が動いているかを確かめてから送り直してください。",
  },
  // MSG-051〜MSG-053 は本質（CR-026）。
  "MSG-051": { kind: "info", text: "Essence の教材はまだ届いていません。" },
  "MSG-052": {
    kind: "warning",
    text: "今朝の Essence の教材がまだ届いていません。",
  },
  "MSG-053": {
    kind: "error",
    text: "{日付} の Essence のセットはありません。",
  },
  // MSG-054〜MSG-056 はチャットからの書き残し（CR-031）。
  "MSG-054": {
    kind: "error",
    text: "内容を開いてから /memo を書いてください。",
  },
  "MSG-055": {
    kind: "error",
    text: "/{コマンド} の後に、残すことを書いてください。",
  },
  "MSG-056": {
    kind: "error",
    text: "残せませんでした。書いた文は欄に残っています。もう一度送ってください。",
  },
  // MSG-057〜MSG-059 はメモの続き（CR-032）。
  "MSG-057": { kind: "error", text: "この言い直しは、もう変えられません。" },
  "MSG-058": {
    kind: "error",
    text: "書き残し {番号} のメモの続きは、今の段では受け取れません。",
  },
  "MSG-059": { kind: "error", text: "書き残し {番号} の /memo はありません。" },
  // MSG-060、MSG-061 は知らせ（CR-033）。
  "MSG-060": { kind: "info", text: "知らせはまだありません。" },
  "MSG-061": {
    kind: "error",
    text: "知らせを残せませんでした（{理由}）。この送信の知らせは1件も残していません。送り直してください。",
  },
  // MSG-062〜MSG-068 は単語帳（CR-034）。
  "MSG-062": { kind: "error", text: "「{語}」はもう単語帳にあります。" },
  "MSG-063": {
    kind: "error",
    text: "この語は、今は記録できません（ほかの端末で答え済みか、二重に送りました）。画面を開き直してください。",
  },
  "MSG-064": { kind: "info", text: "未学習の語はありません。" },
  "MSG-065": { kind: "info", text: "今日の復習は終わりました。" },
  "MSG-066": {
    kind: "confirm",
    text: "「{語}」を単語帳から消します。答えの記録も消えます。消しますか。",
  },
  "MSG-067": { kind: "info", text: "{件数} 語を単語帳に取り込みました。" },
  "MSG-068": {
    kind: "error",
    text: "単語帳に取り込めませんでした（{理由}）。単語帳は変えていません。",
  },
  // MSG-069〜MSG-071 は Books（CR-036）。
  "MSG-069": {
    kind: "info",
    text: "Books の教材の候補はまだ届いていません。",
  },
  "MSG-070": { kind: "error", text: "{月} の教材の候補の一覧はありません。" },
  "MSG-071": {
    kind: "error",
    text: "教材の候補を残せませんでした（{理由}）。この送信の候補は1件も残していません。送り直してください。",
  },
  // MSG-072〜MSG-077 は思考トレ（CR-038）。
  "MSG-072": { kind: "info", text: "思考トレのお題はまだありません。" },
  "MSG-073": { kind: "confirm", text: "確定すると直せません。確定しますか。" },
  "MSG-074": {
    kind: "error",
    text: "{段}を作れませんでした。「送り直す」を押してください。",
  },
  "MSG-075": {
    kind: "error",
    text: "{日付} の思考トレは始まっているので、お題を置き換えません。",
  },
  "MSG-076": {
    kind: "error",
    text: "この段は、今は確定できません（ほかの端末で確定したか、前の段が終わっていません）。画面を開き直してください。",
  },
  "MSG-077": { kind: "error", text: "{日付} のお題はありません。" },
  // MSG-078〜MSG-080 は Designs（CR-043）。
  "MSG-078": {
    kind: "info",
    text: "デザインのリンクはまだありません。上の欄に URL を入れて残してください。",
  },
  "MSG-079": {
    kind: "error",
    text: "URL は http:// か https:// で始まる形で入れてください。",
  },
  "MSG-080": { kind: "info", text: "前に残したリンクです。" },
  // MSG-081、MSG-082 はデザインの解析結果（CR-044）。
  "MSG-081": {
    kind: "info",
    text: "解析したデザインはまだありません。vogue が解析すると、ここにテイスト別に並びます。",
  },
  "MSG-082": { kind: "error", text: "デザインのリンク {番号} はありません。" },
  // MSG-083 はパーツ図鑑（CR-045）。
  "MSG-083": {
    kind: "info",
    text: "パーツ図鑑はまだありません。vogue がパーツの実例を送ると、ここにパーツごとに並びます。",
  },
  // MSG-084〜MSG-086 は記事の画面のアイコンから蔵に入れる（CR-050）。
  "MSG-084": {
    kind: "error",
    text: "蔵に入れられませんでした。もう一度押してください。",
  },
  "MSG-085": {
    kind: "error",
    text: "取り消せませんでした。もう一度押してください。",
  },
  "MSG-086": {
    kind: "error",
    text: "一言を送れませんでした。書いた文は欄に残っています。もう一度送ってください。",
  },
} as const satisfies Record<string, { kind: MessageKind; text: string }>;

export type MessageId = keyof typeof MESSAGES;

export type MessageValues = Readonly<Record<string, string | number>>;

const PLACEHOLDER = /\{([^{}]+)\}/g;

// MSG を引き、`{差し込む値}` を埋めた文言を返す。値が足りなければ例外にする（文言を欠けたまま出さない）。
export function formatMessage(
  id: MessageId,
  values: MessageValues = {},
): string {
  return MESSAGES[id].text.replace(PLACEHOLDER, (_, name: string) => {
    if (!Object.hasOwn(values, name)) {
      throw new Error(`${id} の差し込む値 ${name} が無い`);
    }
    return String(values[name]);
  });
}
