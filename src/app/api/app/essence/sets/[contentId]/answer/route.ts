import type { ContentRouteContext } from "../../../../../_entry/content-state";
import { putEssenceAnswer } from "../../../../../_entry/essence-learning";
import { webContext } from "../../../../../_entry/web-context";

// 本質の完了の道 PUT `/api/app/essence/sets/{contentId}/answer`（DD-01 M11、DD-04 `putEssenceAnswer`。CR-026）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PUT(
  request: Request,
  routeContext: ContentRouteContext,
): Promise<Response> {
  const { deviceApi, essence } = webContext();
  return putEssenceAnswer({ deviceApi, essence })(request, routeContext);
}
