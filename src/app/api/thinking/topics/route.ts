import { postThinkingTopic } from "../../_entry/thinking";
import { webContext } from "../../_entry/web-context";

// 思考トレのお題の受け口 POST `/api/thinking/topics`（DD-04 `postThinkingTopic`。IF-019。CR-038）。配信元 sharpen。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const { logger, senderKeys, thinking } = webContext();
  return postThinkingTopic({ logger, senderKeys, thinking })(request);
}
