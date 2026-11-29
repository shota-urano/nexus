import { listEssenceSets } from "../../../_entry/essence-learning";
import { webContext } from "../../../_entry/web-context";

// 本質の一覧の道 GET `/api/app/essence/sets`（DD-01 M11、DD-04 `listEssenceSets`。CR-026）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  const { deviceApi, essence } = webContext();
  return listEssenceSets({ deviceApi, essence })(request);
}
