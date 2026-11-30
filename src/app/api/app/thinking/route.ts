import { listThinking } from "../../_entry/thinking";
import { webContext } from "../../_entry/web-context";

// 思考トレの一覧の道 GET `/api/app/thinking`（DD-04 `listThinking`。CR-038）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  const { deviceApi, thinking } = webContext();
  return listThinking({ deviceApi, thinking })(request);
}
