import {
  getThinkingRecordForSender,
  type ThinkingRouteContext,
} from "../../../_entry/thinking";
import { webContext } from "../../../_entry/web-context";

// sharpen が思考トレの記録を読む道 GET `/api/thinking/records/{date}`（DD-04 `getThinkingRecordForSender`。
// IF-020。CR-038）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(
  request: Request,
  routeContext: ThinkingRouteContext,
): Promise<Response> {
  const { logger, senderKeys, thinking } = webContext();
  return getThinkingRecordForSender({ logger, senderKeys, thinking })(
    request,
    routeContext,
  );
}
