import {
  DESIGN_ENTRY_KEY_PATTERN,
  DESIGN_ENTRY_MAX_BODY_BYTES,
  DESIGN_PART_EXAMPLES_MAX,
  DESIGN_PART_KEY_PATTERN,
  DESIGN_PART_MAX_BODY_BYTES,
  DESIGN_SCREENSHOT_MAX_BYTES,
  type DesignScreenshotType,
  isDesignUrl,
  markDesignLinksAnalyzedBodySchema,
  NEXUS_ENTRY_KEY_PREFIX,
  nexusEntryKey,
  postDesignLinkBodySchema,
  putDesignEntryBodySchema,
  putDesignPartBodySchema,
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
//   `listDesignEntries`        GET    `/api/app/designs/entries`      端末。解析結果の一覧とテイスト（CR-044）
//   `getDesignEntry`           GET    `/api/app/designs/entries/{entryId}`            端末（CR-044）
//   `getDesignEntryScreenshot` GET    `/api/app/designs/entries/{entryId}/screenshot` 端末（CR-044）
//   `putDesignEntry`           PUT    `/api/designs/entries/{entryKey}` vogue（IF-022。CR-044）
//   `listDesignParts`          GET    `/api/app/designs/parts`        端末。パーツ図鑑（CR-045）
//   `getDesignPartImage`       GET    `/api/app/designs/parts/{partKey}/examples/{position}/image` 端末（CR-045）
//   `putDesignPart`            PUT    `/api/designs/parts/{partKey}`  vogue（IF-023。CR-045）
// - 端末: 3章 P01 で端末の鍵とオリジンを確かめる。本文の形が違えば 400 と MSG-019、
//   URL の形が違えば 400 と MSG-079。残す・消すの失敗は 500 と MSG-003（操作「残す」「消す」）。
// - IF-021: 3章 P02 で vogue の鍵を確かめる（使う連携 IF-021）。通らなければ 401 と MSG-032。
//   印の本文が 64 KiB を超えれば 413 と MSG-034、形が違えば 400 と MSG-033（項目「items」）。
// - IF-022: vogue の鍵（使う連携 IF-022）。本文が 512 KiB を超えれば 413 と MSG-034、形が違えば
//   400 と MSG-033（外れた項目の名前）、本人のリンクが無ければ 404 と MSG-082（DD-02 FN-068、C18）。
// - IF-023: vogue の鍵（使う連携 IF-023）。本文が 2.5 MiB を超えれば 413 と MSG-034、形が違えば
//   400 と MSG-033（外れた項目の名前。DD-02 FN-070、C19）。

const SAVE_TARGET = "FN-065";
const LIST_TARGET = "FN-066";
const SENDER_TARGET = "FN-067";
const ENTRY_TARGET = "FN-068";
const VIEW_TARGET = "FN-069";
const PART_TARGET = "FN-070";
const PART_VIEW_TARGET = "FN-071";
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

export interface DesignEntryRouteContext {
  params: Promise<{ entryId: string }>;
}

export interface DesignEntryKeyRouteContext {
  params: Promise<{ entryKey: string }>;
}

export interface DesignPartKeyRouteContext {
  params: Promise<{ partKey: string }>;
}

export interface DesignPartImageRouteContext {
  params: Promise<{ partKey: string; position: string }>;
}

function readNumberId(text: string): number | null {
  if (!ID_PATTERN.test(text)) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) ? value : null;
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

export function listDesignEntries(
  context: DesignApiContext,
): (request: Request) => Promise<Response> {
  const handle = deviceApi(
    context.deviceApi,
    () => Response.json(context.designs.listEntries()),
    { target: VIEW_TARGET },
  );
  return (request) => handle(request, undefined);
}

export function getDesignEntry(
  context: DesignApiContext,
): (
  request: Request,
  routeContext: DesignEntryRouteContext,
) => Promise<Response> {
  return deviceApi<DesignEntryRouteContext>(
    context.deviceApi,
    async (_request, _info, routeContext) => {
      const entryId = readNumberId((await routeContext.params).entryId);
      const entry = entryId === null ? null : context.designs.getEntry(entryId);
      if (entry === null) return errorResponse(404, "not_found", "MSG-019");
      return Response.json(entry);
    },
    { target: VIEW_TARGET },
  );
}

export function getDesignEntryScreenshot(
  context: DesignApiContext,
): (
  request: Request,
  routeContext: DesignEntryRouteContext,
) => Promise<Response> {
  return deviceApi<DesignEntryRouteContext>(
    context.deviceApi,
    async (_request, _info, routeContext) => {
      const entryId = readNumberId((await routeContext.params).entryId);
      const image =
        entryId === null ? null : context.designs.getEntryScreenshot(entryId);
      if (image === null) return errorResponse(404, "not_found", "MSG-019");
      return new Response(new Uint8Array(image.data), {
        status: 200,
        headers: {
          "content-type": image.type,
          "cache-control": "private, max-age=86400",
          "x-content-type-options": "nosniff",
        },
      });
    },
    { target: VIEW_TARGET },
  );
}

const BASE64_PATTERN =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

// スクリーンショットを戻し、大きさと先頭の印を確かめる（DD-02 FN-068 手順 3）。合わなければ null。
export function decodeDesignScreenshot(screenshot: {
  type: DesignScreenshotType;
  base64: string;
}): Uint8Array | null {
  if (screenshot.base64 === "" || !BASE64_PATTERN.test(screenshot.base64)) {
    return null;
  }
  const data = new Uint8Array(Buffer.from(screenshot.base64, "base64"));
  if (data.length === 0 || data.length > DESIGN_SCREENSHOT_MAX_BYTES) {
    return null;
  }
  const ascii = (from: number, to: number): string =>
    String.fromCharCode(...data.subarray(from, to));
  const ok =
    screenshot.type === "image/jpeg"
      ? data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff
      : data.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
  return ok ? data : null;
}

export function putDesignEntry(
  context: DesignSenderContext,
): (
  request: Request,
  routeContext: DesignEntryKeyRouteContext,
) => Promise<Response> {
  const { logger } = context;
  return senderApi<DesignEntryKeyRouteContext>(
    context,
    async (_request, { requestId, body }, routeContext) => {
      const refuse = (field: string): Response => {
        logger.log({
          level: logLevelOf("INPUT_INVALID"),
          code: "INPUT_INVALID",
          msg: "MSG-033",
          target: ENTRY_TARGET,
          requestId,
        });
        return errorResponse(400, "bad_request", {
          id: "MSG-033",
          values: { 項目: field },
        });
      };
      const { entryKey } = await routeContext.params;
      if (!DESIGN_ENTRY_KEY_PATTERN.test(entryKey)) return refuse("entryKey");
      const json = readJsonBody(body ?? new Uint8Array(0));
      if (!json.ok) return refuse("body");
      const parsed = putDesignEntryBodySchema.safeParse(json.value);
      if (!parsed.success) {
        const first = parsed.error.issues[0]?.path[0];
        return refuse(typeof first === "string" ? first : "body");
      }
      const data = parsed.data;
      if (data.source === "nexus") {
        if (data.designId === undefined) return refuse("designId");
        if (entryKey !== nexusEntryKey(data.designId))
          return refuse("entryKey");
      } else {
        if (data.designId !== undefined) return refuse("designId");
        if (entryKey.startsWith(NEXUS_ENTRY_KEY_PREFIX)) {
          return refuse("entryKey");
        }
      }
      let screenshot: { type: string; data: Uint8Array } | null = null;
      if (data.screenshot !== undefined) {
        const decoded = decodeDesignScreenshot(data.screenshot);
        if (decoded === null) return refuse("screenshot");
        screenshot = { type: data.screenshot.type, data: decoded };
      }
      const result = context.designs.putEntry({
        entryKey,
        body: data,
        screenshot,
      });
      if (result.kind === "no_link") {
        logger.log({
          level: logLevelOf("NOT_FOUND"),
          code: "NOT_FOUND",
          msg: "MSG-082",
          target: ENTRY_TARGET,
          requestId,
        });
        return errorResponse(404, "not_found", {
          id: "MSG-082",
          values: { 番号: data.designId ?? 0 },
        });
      }
      return Response.json(
        { entryId: result.entryId, created: result.created },
        { status: result.created ? 201 : 200 },
      );
    },
    {
      usedInterface: "IF-022",
      target: ENTRY_TARGET,
      maxBodyBytes: DESIGN_ENTRY_MAX_BODY_BYTES,
    },
  );
}

export function listDesignParts(
  context: DesignApiContext,
): (request: Request) => Promise<Response> {
  const handle = deviceApi(
    context.deviceApi,
    () => Response.json(context.designs.listParts()),
    { target: PART_VIEW_TARGET },
  );
  return (request) => handle(request, undefined);
}

export function getDesignPartImage(
  context: DesignApiContext,
): (
  request: Request,
  routeContext: DesignPartImageRouteContext,
) => Promise<Response> {
  return deviceApi<DesignPartImageRouteContext>(
    context.deviceApi,
    async (_request, _info, routeContext) => {
      const { partKey, position } = await routeContext.params;
      const index = readNumberId(position);
      const image =
        !DESIGN_PART_KEY_PATTERN.test(partKey) ||
        index === null ||
        index > DESIGN_PART_EXAMPLES_MAX
          ? null
          : context.designs.getPartImage(partKey, index);
      if (image === null) return errorResponse(404, "not_found", "MSG-019");
      return new Response(new Uint8Array(image.data), {
        status: 200,
        headers: {
          "content-type": image.type,
          "cache-control": "private, max-age=86400",
          "x-content-type-options": "nosniff",
        },
      });
    },
    { target: PART_VIEW_TARGET },
  );
}

export function putDesignPart(
  context: DesignSenderContext,
): (
  request: Request,
  routeContext: DesignPartKeyRouteContext,
) => Promise<Response> {
  const { logger } = context;
  return senderApi<DesignPartKeyRouteContext>(
    context,
    async (_request, { requestId, body }, routeContext) => {
      const refuse = (field: string): Response => {
        logger.log({
          level: logLevelOf("INPUT_INVALID"),
          code: "INPUT_INVALID",
          msg: "MSG-033",
          target: PART_TARGET,
          requestId,
        });
        return errorResponse(400, "bad_request", {
          id: "MSG-033",
          values: { 項目: field },
        });
      };
      const { partKey } = await routeContext.params;
      if (!DESIGN_PART_KEY_PATTERN.test(partKey)) return refuse("partKey");
      const json = readJsonBody(body ?? new Uint8Array(0));
      if (!json.ok) return refuse("body");
      const parsed = putDesignPartBodySchema.safeParse(json.value);
      if (!parsed.success) {
        const first = parsed.error.issues[0]?.path[0];
        return refuse(typeof first === "string" ? first : "body");
      }
      const images: { type: string; data: Uint8Array }[] = [];
      for (const example of parsed.data.examples) {
        const decoded = decodeDesignScreenshot(example.image);
        if (decoded === null) return refuse("examples");
        images.push({ type: example.image.type, data: decoded });
      }
      const result = context.designs.putPart({
        partKey,
        body: parsed.data,
        images,
      });
      return Response.json(
        { partKey, created: result.created },
        { status: result.created ? 201 : 200 },
      );
    },
    {
      usedInterface: "IF-023",
      target: PART_TARGET,
      maxBodyBytes: DESIGN_PART_MAX_BODY_BYTES,
    },
  );
}
