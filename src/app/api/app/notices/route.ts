import { listNotices } from "../../_entry/notice";
import { webContext } from "../../_entry/web-context";

// 知らせの一覧の道 GET `/api/app/notices`（DD-04 `listNotices`。CR-033）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  const { deviceApi, notices } = webContext();
  return listNotices({ deviceApi, notices })(request);
}
