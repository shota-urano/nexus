import {
  getThinking,
  type ThinkingRouteContext,
} from "../../../_entry/thinking";
import { webContext } from "../../../_entry/web-context";

// 思考トレの中身の道 GET `/api/app/thinking/{date}`（DD-04 `getThinking`。CR-038）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(
  request: Request,
  routeContext: ThinkingRouteContext,
): Promise<Response> {
  const { deviceApi, thinking } = webContext();
  return getThinking({ deviceApi, thinking })(request, routeContext);
}
