import { listMemoFollowups } from "../../_entry/memo-followup";
import { webContext } from "../../_entry/web-context";

// メモの続きの道 GET `/api/app/memo-followups`（DD-04 `listMemoFollowups`。CR-032）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  const { deviceApi, memoFollowups } = webContext();
  return listMemoFollowups({ deviceApi, memoFollowups })(request);
}
