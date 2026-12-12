import { listDesignParts } from "../../../_entry/designs";
import { webContext } from "../../../_entry/web-context";

// パーツ図鑑の道 GET `/api/app/designs/parts`（DD-01 M11、DD-04 `listDesignParts`。CR-045）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  const { deviceApi, designs } = webContext();
  return listDesignParts({ deviceApi, designs })(request);
}
