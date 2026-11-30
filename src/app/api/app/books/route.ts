import { listBooksMonths } from "../../_entry/books";
import { webContext } from "../../_entry/web-context";

// Books の月の一覧の道 GET `/api/app/books`（DD-04 `listBooksMonths`。CR-036）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  const { deviceApi, books } = webContext();
  return listBooksMonths({ deviceApi, books })(request);
}
