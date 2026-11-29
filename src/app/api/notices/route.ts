import { postNotices } from "../_entry/notice";
import { webContext } from "../_entry/web-context";

// 知らせの受け口 POST `/api/notices`（DD-04 `postNotices`。IF-015。CR-033）。配信元 vuln-watch と brain-capture。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const { logger, senderKeys, notices } = webContext();
  return postNotices({ logger, senderKeys, notices })(request);
}
