import { listDesignLinks, postDesignLink } from "../../_entry/designs";
import { webContext } from "../../_entry/web-context";

// デザインのリンクの道 GET・POST `/api/app/designs`（DD-01 M11、DD-04 `listDesignLinks`、`postDesignLink`。CR-043）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  const { deviceApi, designs } = webContext();
  return listDesignLinks({ deviceApi, designs })(request);
}

export function POST(request: Request): Promise<Response> {
  const { deviceApi, designs } = webContext();
  return postDesignLink({ deviceApi, designs })(request);
}
