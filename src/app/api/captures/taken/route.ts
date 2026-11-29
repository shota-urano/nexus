import { markCapturesTaken } from "../../_entry/capture";
import { webContext } from "../../_entry/web-context";

// brain-harness が受け取りを返す道 POST `/api/captures/taken`（DD-01 M11、DD-04 `markCapturesTaken`、IF-013。CR-031）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const { logger, senderKeys, captures } = webContext();
  return markCapturesTaken({ logger, senderKeys, captures })(request);
}
