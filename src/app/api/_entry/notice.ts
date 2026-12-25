import {
  NOTICE_SENDERS,
  type NoticeSender,
  noticeBatchSchema,
} from "../../../contracts/notice";
import { failureReason } from "../../../server/ingest";
import type { Notices } from "../../../server/notices";
import { logLevelOf } from "../../../server/shared/errors";
import type { Logger } from "../../../server/shared/logger";
import { type DeviceApiContext, deviceApi } from "./device-api";
import { errorResponse } from "./errors";
import { readJsonBody, type SenderApiContext, senderApi } from "./sender-api";

// 知らせの API（DD-01 M11。DD-02 FN-049、FN-050、DD-04。CR-033）。
// 配信元 vuln-watch、brain-capture、sharpen、se、kura-capture（IF-015。sharpen と se は CR-037、kura-capture は CR-049）:
//   `postNotices`  POST `/api/notices`  本文 `{ items: [{ slug, kind, title, bodyMd? }] }`（1〜100件）
// 端末:
//   `listNotices`  GET `/api/app/notices`
//   `getNotice`    GET `/api/app/notices/{contentId}`
// - `postNotices`: 本文が 1 MiB を超えたら 413 と MSG-034。3章 P02 で鍵を確かめる（使う連携 IF-015）。
//   形が違えば 400 と MSG-033（項目の名前）で、1件も残さない。失敗は 500 と MSG-061。
// - 知らせは AI に渡さない（本人が AI チャットで質問したときだけ、渡す内容に入れる）。

export const NOTICES_MAX_BYTES = 1024 * 1024;
const ID_PATTERN = /^[1-9][0-9]*$/;

export interface NoticeSenderContext extends SenderApiContext {
  logger: Logger;
  notices: Notices;
}

export interface NoticeApiContext {
  deviceApi: DeviceApiContext;
  notices: Notices;
}

export interface NoticeRouteContext {
  params: Promise<{ contentId: string }>;
}

function fieldOf(path: readonly PropertyKey[]): string {
  const name = [...path].reverse().find((part) => typeof part === "string");
  return typeof name === "string" ? name : "本文";
}

export function postNotices(
  context: NoticeSenderContext,
): (request: Request) => Promise<Response> {
  const target = "FN-049";
  const { logger } = context;
  const handle = senderApi(
    context,
    (_request, { requestId, sender, body }) => {
      const json = readJsonBody(body ?? new Uint8Array(0));
      const parsed = json.ok ? noticeBatchSchema.safeParse(json.value) : null;
      if (
        parsed === null ||
        !parsed.success ||
        !(NOTICE_SENDERS as readonly string[]).includes(sender)
      ) {
        const field =
          parsed === null || parsed.success
            ? "本文"
            : fieldOf(parsed.error.issues[0]?.path ?? []);
        logger.log({
          level: logLevelOf("INPUT_INVALID"),
          code: "INPUT_INVALID",
          msg: "MSG-033",
          target,
          requestId,
        });
        return errorResponse(400, "bad_request", {
          id: "MSG-033",
          values: { 項目: field === "items" ? "items" : field },
        });
      }
      return Response.json(
        context.notices.receive(sender as NoticeSender, parsed.data.items),
      );
    },
    {
      usedInterface: "IF-015",
      target,
      maxBodyBytes: NOTICES_MAX_BYTES,
      internalMessage: (error) => ({
        id: "MSG-061",
        values: { 理由: failureReason(error) },
      }),
    },
  );
  return (request) => handle(request, undefined);
}

export function listNotices(
  context: NoticeApiContext,
): (request: Request) => Promise<Response> {
  const handle = deviceApi(
    context.deviceApi,
    () => Response.json({ items: context.notices.list() }),
    { target: "FN-050" },
  );
  return (request) => handle(request, undefined);
}

export function getNotice(
  context: NoticeApiContext,
): (request: Request, routeContext: NoticeRouteContext) => Promise<Response> {
  const target = "FN-050";
  const { logger } = context.deviceApi;
  return deviceApi<NoticeRouteContext>(
    context.deviceApi,
    async (_request, { requestId }, routeContext) => {
      const { contentId: text } = await routeContext.params;
      const value = Number(text);
      if (!ID_PATTERN.test(text) || !Number.isSafeInteger(value)) {
        logger.log({
          level: logLevelOf("NOT_FOUND"),
          code: "NOT_FOUND",
          msg: "MSG-019",
          target,
          requestId,
        });
        return errorResponse(404, "not_found", "MSG-019");
      }
      return Response.json(context.notices.get(value));
    },
    { target },
  );
}
