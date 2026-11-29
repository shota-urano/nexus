import {
  markVocabLearned,
  type VocabWordRouteContext,
} from "../../../../../_entry/vocab";
import { webContext } from "../../../../../_entry/web-context";

// learned の道 POST `/api/app/vocab/words/{wordId}/learned`（DD-04 `markVocabLearned`。CR-034）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(
  request: Request,
  routeContext: VocabWordRouteContext,
): Promise<Response> {
  const { deviceApi, vocab } = webContext();
  return markVocabLearned({ deviceApi, vocab })(request, routeContext);
}
