import {
  type BooksListRouteContext,
  getBooksList,
} from "../../../_entry/books";
import { webContext } from "../../../_entry/web-context";

// Books の月の一覧の中身の道 GET `/api/app/books/{contentId}`（DD-04 `getBooksList`。CR-036）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(
  request: Request,
  routeContext: BooksListRouteContext,
): Promise<Response> {
  const { deviceApi, books } = webContext();
  return getBooksList({ deviceApi, books })(request, routeContext);
}
