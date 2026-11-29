import {
  type CaptureIdRouteContext,
  putMemoRestatement,
} from "../../../../_entry/memo-followup";
import { webContext } from "../../../../_entry/web-context";

// 言い直しの道 PUT `/api/app/memo-followups/{captureId}/restatement`（DD-04 `putMemoRestatement`。CR-032）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PUT(
  request: Request,
  routeContext: CaptureIdRouteContext,
): Promise<Response> {
  const { deviceApi, memoFollowups } = webContext();
  return putMemoRestatement({ deviceApi, memoFollowups })(
    request,
    routeContext,
  );
}
