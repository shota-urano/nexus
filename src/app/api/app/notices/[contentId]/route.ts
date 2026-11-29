import { getNotice, type NoticeRouteContext } from "../../../_entry/notice";
import { webContext } from "../../../_entry/web-context";

// 知らせの中身の道 GET `/api/app/notices/{contentId}`（DD-04 `getNotice`。CR-033）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(
  request: Request,
  routeContext: NoticeRouteContext,
): Promise<Response> {
  const { deviceApi, notices } = webContext();
  return getNotice({ deviceApi, notices })(request, routeContext);
}
