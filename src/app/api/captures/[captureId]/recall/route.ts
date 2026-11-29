import {
  type CaptureIdRouteContext,
  putMemoRecall,
} from "../../../_entry/memo-followup";
import { webContext } from "../../../_entry/web-context";

// brain-harness がメモの続きに送る道 PUT `/api/captures/{captureId}/recall`（DD-04 `putMemoRecall`、IF-014。CR-032）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PUT(
  request: Request,
  routeContext: CaptureIdRouteContext,
): Promise<Response> {
  const { logger, senderKeys, memoFollowups } = webContext();
  return putMemoRecall({ logger, senderKeys, memoFollowups })(
    request,
    routeContext,
  );
}
