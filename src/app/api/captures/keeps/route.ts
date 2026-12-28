import { listKuraKeepsForSender } from "../../_entry/kura-keep";
import { webContext } from "../../_entry/web-context";

// 蔵が、アイコンから入れた物の変更を読む道 GET `/api/captures/keeps`
// （DD-01 M11、DD-04 `listKuraKeepsForSender`、IF-024。CR-050）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  const { logger, senderKeys, kuraKeeps } = webContext();
  return listKuraKeepsForSender({ logger, senderKeys, kuraKeeps })(request);
}
