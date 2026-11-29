import {
  answerVocab,
  type VocabWordRouteContext,
} from "../../../../../_entry/vocab";
import { webContext } from "../../../../../_entry/web-context";

// 復習の答えの道 POST `/api/app/vocab/words/{wordId}/answers`（DD-04 `answerVocab`。CR-034）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(
  request: Request,
  routeContext: VocabWordRouteContext,
): Promise<Response> {
  const { deviceApi, vocab } = webContext();
  return answerVocab({ deviceApi, vocab })(request, routeContext);
}
