import { markKuraKeepsTaken } from "../../../_entry/kura-keep";
import { webContext } from "../../../_entry/web-context";

// 蔵が受け取りを返す道 POST `/api/captures/keeps/taken`
// （DD-01 M11、DD-04 `markKuraKeepsTaken`、IF-024。CR-050）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const { logger, senderKeys, kuraKeeps } = webContext();
  return markKuraKeepsTaken({ logger, senderKeys, kuraKeeps })(request);
}
