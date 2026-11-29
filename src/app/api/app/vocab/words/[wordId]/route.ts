import {
  deleteVocabWord,
  editVocabWord,
  type VocabWordRouteContext,
} from "../../../../_entry/vocab";
import { webContext } from "../../../../_entry/web-context";

// 単語帳の1語の道 PUT・DELETE `/api/app/vocab/words/{wordId}`（DD-04 `editVocabWord`、`deleteVocabWord`。CR-034）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PUT(
  request: Request,
  routeContext: VocabWordRouteContext,
): Promise<Response> {
  const { deviceApi, vocab } = webContext();
  return editVocabWord({ deviceApi, vocab })(request, routeContext);
}

export function DELETE(
  request: Request,
  routeContext: VocabWordRouteContext,
): Promise<Response> {
  const { deviceApi, vocab } = webContext();
  return deleteVocabWord({ deviceApi, vocab })(request, routeContext);
}
