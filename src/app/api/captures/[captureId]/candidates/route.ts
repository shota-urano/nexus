import {
  type CaptureIdRouteContext,
  putMemoCandidates,
} from "../../../_entry/memo-followup";
import { webContext } from "../../../_entry/web-context";

// brain-harness がメモの続きに送る道 PUT `/api/captures/{captureId}/candidates`（DD-04 `putMemoCandidates`、IF-014。CR-032）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PUT(
  request: Request,
  routeContext: CaptureIdRouteContext,
): Promise<Response> {
  const { logger, senderKeys, memoFollowups } = webContext();
  return putMemoCandidates({ logger, senderKeys, memoFollowups })(
    request,
    routeContext,
  );
}
