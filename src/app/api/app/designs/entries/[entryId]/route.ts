import {
  type DesignEntryRouteContext,
  getDesignEntry,
} from "../../../../_entry/designs";
import { webContext } from "../../../../_entry/web-context";

// デザインの解析結果1件の道 GET `/api/app/designs/entries/{entryId}`（DD-01 M11、DD-04 `getDesignEntry`。CR-044）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(
  request: Request,
  routeContext: DesignEntryRouteContext,
): Promise<Response> {
  const { deviceApi, designs } = webContext();
  return getDesignEntry({ deviceApi, designs })(request, routeContext);
}
