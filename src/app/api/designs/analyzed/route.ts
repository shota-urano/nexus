import { markDesignLinksAnalyzed } from "../../_entry/designs";
import { webContext } from "../../_entry/web-context";

// vogue が解析済みの印を返す道 POST `/api/designs/analyzed`
// （DD-01 M11、DD-04 `markDesignLinksAnalyzed`、IF-021。CR-043）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const { logger, senderKeys, designs } = webContext();
  return markDesignLinksAnalyzed({ logger, senderKeys, designs })(request);
}
