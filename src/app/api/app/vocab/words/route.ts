import { addVocabWord, listVocabWords } from "../../../_entry/vocab";
import { webContext } from "../../../_entry/web-context";

// 単語帳の語の道 GET・POST `/api/app/vocab/words`（DD-04 `listVocabWords`、`addVocabWord`。CR-034）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  const { deviceApi, vocab } = webContext();
  return listVocabWords({ deviceApi, vocab })(request);
}

export function POST(request: Request): Promise<Response> {
  const { deviceApi, vocab } = webContext();
  return addVocabWord({ deviceApi, vocab })(request);
}
