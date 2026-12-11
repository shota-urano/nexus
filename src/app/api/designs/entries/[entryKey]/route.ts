import {
  type DesignEntryKeyRouteContext,
  putDesignEntry,
} from "../../../_entry/designs";
import { webContext } from "../../../_entry/web-context";

// vogue がデザインの解析結果1件を送る道 PUT `/api/designs/entries/{entryKey}`
// （DD-01 M11、DD-04 `putDesignEntry`、IF-022。CR-044）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PUT(
  request: Request,
  routeContext: DesignEntryKeyRouteContext,
): Promise<Response> {
  const { logger, senderKeys, designs } = webContext();
  return putDesignEntry({ logger, senderKeys, designs })(request, routeContext);
}
