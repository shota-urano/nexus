import { postCapture } from "../../_entry/capture";
import { webContext } from "../../_entry/web-context";

// 書き残しの道 POST `/api/app/captures`（DD-01 M11、DD-04 `postCapture`。CR-031）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const { deviceApi, captures } = webContext();
  return postCapture({ deviceApi, captures })(request);
}
