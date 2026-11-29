import type { ContentRouteContext } from "../../../../../_entry/content-state";
import { getEssenceImage } from "../../../../../_entry/essence-learning";
import { webContext } from "../../../../../_entry/web-context";

// 本質の4コマの画像の道 GET `/api/app/essence/sets/{contentId}/image`（DD-01 M11、DD-04 `getEssenceImage`。CR-026）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(
  request: Request,
  routeContext: ContentRouteContext,
): Promise<Response> {
  const { deviceApi, essence } = webContext();
  return getEssenceImage({ deviceApi, essence })(request, routeContext);
}
