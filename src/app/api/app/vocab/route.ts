import { getVocabState } from "../../_entry/vocab";
import { webContext } from "../../_entry/web-context";

// 単語帳の道 GET `/api/app/vocab`（DD-04 `getVocabState`。CR-034）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  const { deviceApi, vocab } = webContext();
  return getVocabState({ deviceApi, vocab })(request);
}
