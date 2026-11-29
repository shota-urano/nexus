import { listCapturesForSender } from "../_entry/capture";
import { webContext } from "../_entry/web-context";

// brain-harness が書き残しを読む道 GET `/api/captures`（DD-01 M11、DD-04 `listCapturesForSender`、IF-013。CR-031）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  const { logger, senderKeys, captures } = webContext();
  return listCapturesForSender({ logger, senderKeys, captures })(request);
}
