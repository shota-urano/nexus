import {
  putThinkingWeakness,
  type ThinkingRouteContext,
} from "../../../../_entry/thinking";
import { webContext } from "../../../../_entry/web-context";

// 弱点1行の確定の道 PUT `/api/app/thinking/{date}/weakness`（DD-04 `putThinkingWeakness`。CR-038）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PUT(
  request: Request,
  routeContext: ThinkingRouteContext,
): Promise<Response> {
  const { deviceApi, thinking } = webContext();
  return putThinkingWeakness({ deviceApi, thinking })(request, routeContext);
}
