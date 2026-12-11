import {
  isDesignUrl,
  markDesignLinksAnalyzedBodySchema,
  postDesignLinkBodySchema,
} from "../../../contracts/designs";
import type { Designs } from "../../../server/designs";
import { logLevelOf } from "../../../server/shared/errors";
import type { Logger } from "../../../server/shared/logger";
import { type DeviceApiContext, deviceApi } from "./device-api";
import { errorResponse } from "./errors";
import { readJsonBody, type SenderApiContext, senderApi } from "./sender-api";

// デザインのリンクの API（DD-01 M11。DD-02 FN-065〜FN-067、DD-04。CR-043）。
//   `listDesignLinks`          GET    `/api/app/designs`              端末。残したリンクの一覧
//   `postDesignLink`           POST   `/api/app/designs`              端末。本文 `{ url, note?, kind? }`
//   `deleteDesignLink`         DELETE `/api/app/designs/{designId}`   端末。もう無くても 204
//   `listDesignLinksForSender` GET    `/api/designs`                  vogue（IF-021）。まだ解析していないリンク
//   `markDesignLinksAnalyzed`  POST   `/api/designs/analyzed`         vogue（IF-021）。本文 `{ items }`
// - 端末: 3章 P01 で端末の鍵とオリジンを確かめる。本文の形が違えば 400 と MSG-019、
//   URL の形が違えば 400 と MSG-079。残す・消すの失敗は 500 と MSG-003（操作「残す」「消す」）。
// - IF-021: 3章 P02 で vogue の鍵を確かめる（使う連携 IF-021）。通らなければ 401 と MSG-032。
//   印の本文が 64 KiB を超えれば 413 と MSG-034、形が違えば 400 と MSG-033（項目「items」）。

const SAVE_TARGET = "FN-065";
const LIST_TARGET = "FN-066";
const SENDER_TARGET = "FN-067";
const ID_PATTERN = /^[1-9][0-9]*$/;
// 印の本文の上限（BD-06 IF-021 3.2）。
const ANALYZED_MAX_BYTES = 64 * 1024;

export interface DesignApiContext {
  deviceApi: DeviceApiContext;
  designs: Designs;
}

export interface DesignSenderContext extends SenderApiContext {
  logger: Logger;
  designs: Designs;
}

export interface DesignRouteContext {
  params: Promise<{ designId: string }>;
}

async function readDesignId(
  routeContext: DesignRouteContext,
): Promise<number | null> {
  const { designId } = await routeContext.params;
  if (!ID_PATTERN.test(designId)) return null;
  const value = Number(designId);
  return Number.isSafeInteger(value) ? value : null;
}

export function listDesignLinks(
  context: DesignApiContext,
): (request: Request) => Promise<Response> {
  const handle = deviceApi(
    context.deviceApi,
    () => Response.json({ items: context.designs.list() }),
    { target: LIST_TARGET },
  );
  return (request) => handle(request, undefined);
}

export function postDesignLink(
  context: DesignApiContext,
): (request: Request) => Promise<Response> {
  const { logger } = context.deviceApi;
  const handle = deviceApi(
    context.deviceApi,
    async (request, { requestId }) => {
      let body: unknown;
      try {
        body = JSON.parse(await request.text()) as unknown;
      } catch {
        body = undefined;
      }
      const parsed = postDesignLinkBodySchema.safeParse(body);
      const url = parsed.success ? parsed.data.url.trim() : "";
      if (!parsed.success || !isDesignUrl(url)) {
        const msg = parsed.success ? "MSG-079" : "MSG-019";
        logger.log({
          level: logLevelOf("INPUT_INVALID"),
          code: "INPUT_INVALID",
          msg,
          target: SAVE_TARGET,
          requestId,
        });
        return errorResponse(400, "bad_request", msg);
      }
      const result = context.designs.add({
        url,
        note: parsed.data.note,
        kind: parsed.data.kind,
      });
      return Response.json(result, { status: result.duplicate ? 200 : 201 });
    },
    {
      target: SAVE_TARGET,
      messages: { 500: { id: "MSG-003", values: { 操作: "残す" } } },
    },
  );
  return (request) => handle(request, undefined);
}

export function deleteDesignLink(
  context: DesignApiContext,
): (request: Request, routeContext: DesignRouteContext) => Promise<Response> {
  return deviceApi<DesignRouteContext>(
    context.deviceApi,
    async (_request, _info, routeContext) => {
      const designId = await readDesignId(routeContext);
      if (designId === null) return errorResponse(404, "not_found", "MSG-019");
      context.designs.remove(designId);
      return new Response(null, { status: 204 });
    },
    {
      target: LIST_TARGET,
      messages: { 500: { id: "MSG-003", values: { 操作: "消す" } } },
    },
  );
}

export function listDesignLinksForSender(
  context: DesignSenderContext,
): (request: Request) => Promise<Response> {
  const handle = senderApi(
    context,
    () => Response.json({ items: context.designs.listPending() }),
    { usedInterface: "IF-021", target: SENDER_TARGET },
  );
  return (request) => handle(request, undefined);
}

export function markDesignLinksAnalyzed(
  context: DesignSenderContext,
): (request: Request) => Promise<Response> {
  const { logger } = context;
  const handle = senderApi(
    context,
    (_request, { requestId, body }) => {
      const json = readJsonBody(body ?? new Uint8Array(0));
      const parsed = json.ok
        ? markDesignLinksAnalyzedBodySchema.safeParse(json.value)
        : null;
      if (parsed === null || !parsed.success) {
        logger.log({
          level: logLevelOf("INPUT_INVALID"),
          code: "INPUT_INVALID",
          msg: "MSG-033",
          target: SENDER_TARGET,
          requestId,
        });
        return errorResponse(400, "bad_request", {
          id: "MSG-033",
          values: { 項目: "items" },
        });
      }
      return Response.json({
        analyzedCount: context.designs.markAnalyzed(parsed.data.items),
      });
    },
    {
      usedInterface: "IF-021",
      target: SENDER_TARGET,
      maxBodyBytes: ANALYZED_MAX_BYTES,
    },
  );
  return (request) => handle(request, undefined);
}
