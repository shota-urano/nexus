import type { DateRouteContext } from "../../../../_entry/english-provide";
import { putEssenceGrading } from "../../../../_entry/essence-sender";
import { webContext } from "../../../../_entry/web-context";

// sharpen が本質の採点を返す道 PUT `/api/learning/sets/{date}/grading`
// （DD-01 M11、DD-04 `putEssenceGrading`、IF-006。CR-026）。処理は `putEssenceGrading` に任せる。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PUT(
  request: Request,
  routeContext: DateRouteContext,
): Promise<Response> {
  const { logger, senderKeys, essenceForSender, clock } = webContext();
  return putEssenceGrading({ logger, senderKeys, essenceForSender, clock })(
    request,
    routeContext,
  );
}
