import { postBooksList } from "../_entry/books";
import { webContext } from "../_entry/web-context";

// 教材の候補の一覧の受け口 POST `/api/books`（DD-04 `postBooksList`。IF-017。CR-036）。配信元 sharpen。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const { logger, senderKeys, books } = webContext();
  return postBooksList({ logger, senderKeys, books })(request);
}
