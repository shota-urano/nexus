import {
  type DesignEntryRouteContext,
  getDesignEntryScreenshot,
} from "../../../../../_entry/designs";
import { webContext } from "../../../../../_entry/web-context";

// デザインの解析結果のスクリーンショットの道 GET `/api/app/designs/entries/{entryId}/screenshot`
// （DD-01 M11、DD-04 `getDesignEntryScreenshot`。CR-044）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(
  request: Request,
  routeContext: DesignEntryRouteContext,
): Promise<Response> {
  const { deviceApi, designs } = webContext();
  return getDesignEntryScreenshot({ deviceApi, designs })(
    request,
    routeContext,
  );
}
