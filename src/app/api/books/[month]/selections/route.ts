import {
  type BooksMonthRouteContext,
  getBooksSelections,
} from "../../../_entry/books";
import { webContext } from "../../../_entry/web-context";

// sharpen が選択を読む道 GET `/api/books/{month}/selections`（DD-04 `getBooksSelections`。IF-018。CR-036）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(
  request: Request,
  routeContext: BooksMonthRouteContext,
): Promise<Response> {
  const { logger, senderKeys, books } = webContext();
  return getBooksSelections({ logger, senderKeys, books })(
    request,
    routeContext,
  );
}
