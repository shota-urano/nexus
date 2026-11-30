import {
  type BookSelectionRouteContext,
  setBookSelection,
} from "../../../../../../_entry/books";
import { webContext } from "../../../../../../_entry/web-context";

// 候補の選択の道 PUT `/api/app/books/{contentId}/candidates/{candidateId}/selection`
// （DD-04 `setBookSelection`。CR-036）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PUT(
  request: Request,
  routeContext: BookSelectionRouteContext,
): Promise<Response> {
  const { deviceApi, books } = webContext();
  return setBookSelection({ deviceApi, books })(request, routeContext);
}
