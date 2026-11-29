import type { DateRouteContext } from "../../../../_entry/english-provide";
import { putEssenceImage } from "../../../../_entry/essence-sender";
import { webContext } from "../../../../_entry/web-context";

// sharpen が本質の4コマの画像を送る道 PUT `/api/learning/sets/{date}/image?lane=liberal`
// （DD-01 M11、DD-04 `putEssenceImage`、IF-002 3.3。CR-026）。処理は `putEssenceImage` に任せる。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PUT(
  request: Request,
  routeContext: DateRouteContext,
): Promise<Response> {
  const { logger, senderKeys, essenceForSender, clock } = webContext();
  return putEssenceImage({ logger, senderKeys, essenceForSender, clock })(
    request,
    routeContext,
  );
}
