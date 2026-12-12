import { listDesignLinksForSender } from "../_entry/designs";
import { webContext } from "../_entry/web-context";

// vogue がまだ解析していないデザインのリンクを読む道 GET `/api/designs`
// （DD-01 M11、DD-04 `listDesignLinksForSender`、IF-021。CR-043）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  const { logger, senderKeys, designs } = webContext();
  return listDesignLinksForSender({ logger, senderKeys, designs })(request);
}
