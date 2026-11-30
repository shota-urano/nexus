import {
  openThinking,
  type ThinkingRouteContext,
} from "../../../../_entry/thinking";
import { webContext } from "../../../../_entry/web-context";

// 思考トレを開いた日時の道 POST `/api/app/thinking/{date}/opened`（DD-04 `openThinking`。CR-038）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(
  request: Request,
  routeContext: ThinkingRouteContext,
): Promise<Response> {
  const { deviceApi, thinking } = webContext();
  return openThinking({ deviceApi, thinking })(request, routeContext);
}
