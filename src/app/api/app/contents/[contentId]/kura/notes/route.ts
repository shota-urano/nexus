import type { ContentRouteContext } from "../../../../../_entry/content-state";
import { addKuraKeepNote } from "../../../../../_entry/kura-keep";
import { webContext } from "../../../../../_entry/web-context";

// 蔵に入れた物に一言を足す道 POST `/api/app/contents/{contentId}/kura/notes`
// （DD-01 M11、DD-04 `addKuraKeepNote`。CR-050）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(
  request: Request,
  routeContext: ContentRouteContext,
): Promise<Response> {
  const { deviceApi, kuraKeeps } = webContext();
  return addKuraKeepNote({ deviceApi, kuraKeeps })(request, routeContext);
}
