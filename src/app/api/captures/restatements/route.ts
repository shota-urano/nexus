import { listMemoRestatements } from "../../_entry/memo-followup";
import { webContext } from "../../_entry/web-context";

// brain-harness が言い直しを読む道 GET `/api/captures/restatements`（DD-04 `listMemoRestatements`、IF-014。CR-032）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  const { logger, senderKeys, memoFollowups } = webContext();
  return listMemoRestatements({ logger, senderKeys, memoFollowups })(request);
}
