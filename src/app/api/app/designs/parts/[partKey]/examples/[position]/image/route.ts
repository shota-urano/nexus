import {
  type DesignPartImageRouteContext,
  getDesignPartImage,
} from "../../../../../../../_entry/designs";
import { webContext } from "../../../../../../../_entry/web-context";

// パーツの実例の画像の道 GET `/api/app/designs/parts/{partKey}/examples/{position}/image`
// （DD-01 M11、DD-04 `getDesignPartImage`。CR-045）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(
  request: Request,
  routeContext: DesignPartImageRouteContext,
): Promise<Response> {
  const { deviceApi, designs } = webContext();
  return getDesignPartImage({ deviceApi, designs })(request, routeContext);
}
