import {
  type DesignPartKeyRouteContext,
  putDesignPart,
} from "../../../_entry/designs";
import { webContext } from "../../../_entry/web-context";

// vogue がパーツ図鑑のパーツ1つを送る道 PUT `/api/designs/parts/{partKey}`
// （DD-01 M11、DD-04 `putDesignPart`、IF-023。CR-045）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PUT(
  request: Request,
  routeContext: DesignPartKeyRouteContext,
): Promise<Response> {
  const { logger, senderKeys, designs } = webContext();
  return putDesignPart({ logger, senderKeys, designs })(request, routeContext);
}
