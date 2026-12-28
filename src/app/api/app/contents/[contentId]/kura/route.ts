import type { ContentRouteContext } from "../../../../_entry/content-state";
import { getKuraKeep, putKuraKeep } from "../../../../_entry/kura-keep";
import { webContext } from "../../../../_entry/web-context";

// 記事の画面のアイコンの道 GET・PUT `/api/app/contents/{contentId}/kura`
// （DD-01 M11、DD-04 `getKuraKeep`、`putKuraKeep`。CR-050）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(
  request: Request,
  routeContext: ContentRouteContext,
): Promise<Response> {
  const { deviceApi, kuraKeeps } = webContext();
  return getKuraKeep({ deviceApi, kuraKeeps })(request, routeContext);
}

export function PUT(
  request: Request,
  routeContext: ContentRouteContext,
): Promise<Response> {
  const { deviceApi, kuraKeeps } = webContext();
  return putKuraKeep({ deviceApi, kuraKeeps })(request, routeContext);
}
