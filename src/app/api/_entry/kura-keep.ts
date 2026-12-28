import type { z } from "zod";
import {
  addKuraKeepNoteBodySchema,
  markKuraKeepsTakenBodySchema,
  putKuraKeepBodySchema,
} from "../../../contracts/kura-keep";
import type { KuraKeeps } from "../../../server/captures/keeps";
import { logLevelOf } from "../../../server/shared/errors";
import type { Logger } from "../../../server/shared/logger";
import type { MessageId } from "../../../server/shared/messages";
import type { ContentRouteContext } from "./content-state";
import { type DeviceApiContext, deviceApi } from "./device-api";
import { errorResponse } from "./errors";
import { readJsonBody, type SenderApiContext, senderApi } from "./sender-api";

// 記事の画面のアイコンから蔵に入れる API（DD-01 M11。DD-02 FN-072、FN-073、DD-04。CR-050）。
//   `getKuraKeep`      GET  `/api/app/contents/{contentId}/kura`        端末。入れてあるかと一言
//   `putKuraKeep`      PUT  `/api/app/contents/{contentId}/kura`        端末。本文 `{ isKept }`。何度送っても同じ
//   `addKuraKeepNote`  POST `/api/app/contents/{contentId}/kura/notes`  端末。本文 `{ text }`
//   `listKuraKeepsForSender` GET  `/api/captures/keeps`        kura-capture（IF-024）。まだ渡していない変更
//   `markKuraKeepsTaken`     POST `/api/captures/keeps/taken`  kura-capture（IF-024）。本文 `{ items: [{ key, revision }] }`
// - 端末: 形の違いと、置かない種類の内容は 400 と MSG-019。内容が無ければ 404 と MSG-019。
//   失敗は 500 と、入れるは MSG-084、取り消すは MSG-085、一言は MSG-086。
// - 配信元: 鍵が通らなければ 401 と MSG-032、受け取りの形が違えば 400 と MSG-033。

const DEVICE_TARGET = "FN-072";
const SENDER_TARGET = "FN-073";
const ID_PATTERN = /^[1-9][0-9]*$/;
// 受け取りの本文の上限（100件で足りる大きさ）。
const TAKEN_MAX_BYTES = 16 * 1024;

export interface KuraKeepApiContext {
  deviceApi: DeviceApiContext;
  kuraKeeps: KuraKeeps;
}

export interface KuraKeepSenderContext extends SenderApiContext {
  logger: Logger;
  kuraKeeps: KuraKeeps;
}

type Handler = (
  request: Request,
  routeContext: ContentRouteContext,
) => Promise<Response>;

async function readBody<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<T | null> {
  try {
    const parsed = schema.safeParse(JSON.parse(await request.text()));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

// 内容ID と本文を確かめてから `run` を呼ぶ。本文は、失敗の MSG を決めるために P01 より先に読んである。
function handle<T>(
  context: KuraKeepApiContext,
  body: T | null,
  run: (contentId: number, body: T) => Response,
  failed: MessageId = "MSG-019",
): Handler {
  const { logger } = context.deviceApi;
  return deviceApi<ContentRouteContext>(
    context.deviceApi,
    async (_request, { requestId }, routeContext) => {
      const { contentId } = await routeContext.params;
      const id = ID_PATTERN.test(contentId) ? Number(contentId) : NaN;
      if (!Number.isSafeInteger(id) || body === null) {
        logger.log({
          level: logLevelOf("INPUT_INVALID"),
          code: "INPUT_INVALID",
          msg: "MSG-019",
          target: DEVICE_TARGET,
          requestId,
        });
        return errorResponse(400, "bad_request", "MSG-019");
      }
      return run(id, body);
    },
    { target: DEVICE_TARGET, messages: { 500: failed } },
  );
}

export function getKuraKeep(context: KuraKeepApiContext): Handler {
  return handle(context, {}, (id) => Response.json(context.kuraKeeps.get(id)));
}

export function putKuraKeep(context: KuraKeepApiContext): Handler {
  return async (request, routeContext) => {
    const body = await readBody(request.clone(), putKuraKeepBodySchema);
    return handle(
      context,
      body,
      (id, { isKept }) => Response.json(context.kuraKeeps.set(id, isKept)),
      body?.isKept === false ? "MSG-085" : "MSG-084",
    )(request, routeContext);
  };
}

export function addKuraKeepNote(context: KuraKeepApiContext): Handler {
  return async (request, routeContext) =>
    handle(
      context,
      await readBody(request.clone(), addKuraKeepNoteBodySchema),
      (id, { text }) =>
        Response.json(context.kuraKeeps.addNote(id, text), { status: 201 }),
      "MSG-086",
    )(request, routeContext);
}

export function listKuraKeepsForSender(
  context: KuraKeepSenderContext,
): (request: Request) => Promise<Response> {
  const run = senderApi(
    context,
    () => Response.json({ items: context.kuraKeeps.listPending() }),
    { usedInterface: "IF-024", target: SENDER_TARGET },
  );
  return (request) => run(request, undefined);
}

export function markKuraKeepsTaken(
  context: KuraKeepSenderContext,
): (request: Request) => Promise<Response> {
  const { logger } = context;
  const run = senderApi(
    context,
    (_request, { requestId, body }) => {
      const json = readJsonBody(body ?? new Uint8Array(0));
      const parsed = json.ok
        ? markKuraKeepsTakenBodySchema.safeParse(json.value)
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
        takenCount: context.kuraKeeps.markTaken(parsed.data.items),
      });
    },
    {
      usedInterface: "IF-024",
      target: SENDER_TARGET,
      maxBodyBytes: TAKEN_MAX_BYTES,
    },
  );
  return (request) => run(request, undefined);
}
