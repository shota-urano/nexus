import {
  postThinkingTurn,
  type ThinkingRouteContext,
} from "../../../../_entry/thinking";
import { webContext } from "../../../../_entry/web-context";

// 壁打ちの本人の発言の道 POST `/api/app/thinking/{date}/turns`（DD-04 `postThinkingTurn`。CR-046）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(
  request: Request,
  routeContext: ThinkingRouteContext,
): Promise<Response> {
  const { deviceApi, thinking } = webContext();
  return postThinkingTurn({ deviceApi, thinking })(request, routeContext);
}
