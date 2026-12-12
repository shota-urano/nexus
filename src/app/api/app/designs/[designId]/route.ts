import {
  type DesignRouteContext,
  deleteDesignLink,
} from "../../../_entry/designs";
import { webContext } from "../../../_entry/web-context";

// デザインのリンクを消す道 DELETE `/api/app/designs/{designId}`（DD-01 M11、DD-04 `deleteDesignLink`。CR-043）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function DELETE(
  request: Request,
  routeContext: DesignRouteContext,
): Promise<Response> {
  const { deviceApi, designs } = webContext();
  return deleteDesignLink({ deviceApi, designs })(request, routeContext);
}
