import { markMemoRestatementsTaken } from "../../../_entry/memo-followup";
import { webContext } from "../../../_entry/web-context";

// brain-harness が言い直しの受け取りを返す道 POST `/api/captures/restatements/taken`
// （DD-04 `markMemoRestatementsTaken`、IF-014。CR-032）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const { logger, senderKeys, memoFollowups } = webContext();
  return markMemoRestatementsTaken({ logger, senderKeys, memoFollowups })(
    request,
  );
}
