import {
  retryThinkingRun,
  type ThinkingRouteContext,
} from "../../../../_entry/thinking";
import { webContext } from "../../../../_entry/web-context";

// 反論と評価の送り直しの道 POST `/api/app/thinking/{date}/retry`（DD-04 `retryThinkingRun`。CR-038）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(
  request: Request,
  routeContext: ThinkingRouteContext,
): Promise<Response> {
  const { deviceApi, thinking } = webContext();
  return retryThinkingRun({ deviceApi, thinking })(request, routeContext);
}
