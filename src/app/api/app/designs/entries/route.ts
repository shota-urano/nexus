import { listDesignEntries } from "../../../_entry/designs";
import { webContext } from "../../../_entry/web-context";

// デザインの解析結果の一覧の道 GET `/api/app/designs/entries`（DD-01 M11、DD-04 `listDesignEntries`。CR-044）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  const { deviceApi, designs } = webContext();
  return listDesignEntries({ deviceApi, designs })(request);
}
