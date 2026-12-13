import {
  postThinkingTimer,
  type ThinkingRouteContext,
} from "../../../../_entry/thinking";
import { webContext } from "../../../../_entry/web-context";

// 時計の中断・再開・入力中の知らせの道 POST `/api/app/thinking/{date}/timer`（DD-04 `postThinkingTimer`。CR-046）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(
  request: Request,
  routeContext: ThinkingRouteContext,
): Promise<Response> {
  const { deviceApi, thinking } = webContext();
  return postThinkingTimer({ deviceApi, thinking })(request, routeContext);
}
