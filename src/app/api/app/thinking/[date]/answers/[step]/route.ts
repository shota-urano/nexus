import {
  putThinkingAnswer,
  type ThinkingStepRouteContext,
} from "../../../../../_entry/thinking";
import { webContext } from "../../../../../_entry/web-context";

// 思考トレの答えの確定の道 PUT `/api/app/thinking/{date}/answers/{step}`（DD-04 `putThinkingAnswer`。CR-038）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PUT(
  request: Request,
  routeContext: ThinkingStepRouteContext,
): Promise<Response> {
  const { deviceApi, thinking } = webContext();
  return putThinkingAnswer({ deviceApi, thinking })(request, routeContext);
}
