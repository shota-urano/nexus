import type { ContentRouteContext } from "../../../../_entry/content-state";
import { getEssenceSet } from "../../../../_entry/essence-learning";
import { webContext } from "../../../../_entry/web-context";

// 本質の教材の道 GET `/api/app/essence/sets/{contentId}`（DD-01 M11、DD-04 `getEssenceSet`。CR-026）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(
  request: Request,
  routeContext: ContentRouteContext,
): Promise<Response> {
  const { deviceApi, essence } = webContext();
  return getEssenceSet({ deviceApi, essence })(request, routeContext);
}
