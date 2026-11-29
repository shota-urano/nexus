import type { ConversationRouteContext } from "../../../../_entry/conversation";
import { listConversationCaptures } from "../../../../_entry/memo-followup";
import { webContext } from "../../../../_entry/web-context";

// 会話の中の書き残しの道 GET `/api/app/conversations/{conversationId}/captures`
// （DD-04 `listConversationCaptures`。CR-032）。書き残しとメモの続きを返す。会話の発言とは別に読み、
// AI に渡す文脈には入れない。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(
  request: Request,
  routeContext: ConversationRouteContext,
): Promise<Response> {
  const { deviceApi, memoFollowups } = webContext();
  return listConversationCaptures({ deviceApi, memoFollowups })(
    request,
    routeContext,
  );
}
