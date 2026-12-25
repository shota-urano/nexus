import {
  markCapturesTakenBodySchema,
  postCaptureBodySchema,
} from "../../../contracts/capture";
import type { Captures } from "../../../server/captures";
import { logLevelOf } from "../../../server/shared/errors";
import type { Logger } from "../../../server/shared/logger";
import { type DeviceApiContext, deviceApi } from "./device-api";
import { errorResponse } from "./errors";
import { readJsonBody, type SenderApiContext, senderApi } from "./sender-api";

// チャットからの書き残しの API（DD-01 M11。DD-02 FN-043、FN-044、DD-04。CR-031）。
//   `postCapture`         POST `/api/app/captures`        端末。本文 `{ kind, text, target?, conversationId? }`
//   `listCapturesForSender` GET  `/api/captures`          brain-capture と kura-capture（IF-013）。まだ渡していない書き残し
//   `markCapturesTaken`   POST `/api/captures/taken`      brain-capture と kura-capture（IF-013）。本文 `{ captureIds }`
// 書き残しは AI に渡さない。AI の待ち行列も会話も触らない（RD-03 R30）。
// - `postCapture`: 3章 P01 で端末の鍵とオリジンを確かめる。本文の形が違えば 400 と MSG-019。
//   `/memo` で対象が無ければ 400 と MSG-054。対象の内容か会話が無ければ 404 と MSG-019（会話は CR-032）。失敗は 500 と MSG-056。
// - IF-013: 3章 P02 で鍵を確かめる（使う連携 IF-013）。通らなければ 401 と MSG-032。
//   渡すのも受け取りを受けるのも、その配信元の受け持つ種類だけ（brain-capture は memo、kura-capture は kura・try・neta。CR-049）。
//   受け取りの本文の形が違えば 400 と MSG-033。

const CAPTURE_TARGET = "FN-043";
const SENDER_TARGET = "FN-044";
// 受け取りの本文の上限（番号100件で足りる大きさ）。
const TAKEN_MAX_BYTES = 16 * 1024;

export interface CaptureApiContext {
  deviceApi: DeviceApiContext;
  captures: Captures;
}

export interface CaptureSenderContext extends SenderApiContext {
  logger: Logger;
  captures: Captures;
}

export function postCapture(
  context: CaptureApiContext,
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
      const parsed = postCaptureBodySchema.safeParse(body);
      if (!parsed.success) {
        logger.log({
          level: logLevelOf("INPUT_INVALID"),
          code: "INPUT_INVALID",
          msg: "MSG-019",
          target: CAPTURE_TARGET,
          requestId,
        });
        return errorResponse(400, "bad_request", "MSG-019");
      }
      const { kind, text, target, conversationId } = parsed.data;
      return Response.json(
        context.captures.add(
          kind,
          text,
          target ?? null,
          conversationId ?? null,
        ),
        {
          status: 201,
        },
      );
    },
    { target: CAPTURE_TARGET, messages: { 500: "MSG-056" } },
  );
  return (request) => handle(request, undefined);
}

export function listCapturesForSender(
  context: CaptureSenderContext,
): (request: Request) => Promise<Response> {
  const handle = senderApi(
    context,
    (_request, { sender }) =>
      Response.json({ items: context.captures.listPending(sender) }),
    { usedInterface: "IF-013", target: SENDER_TARGET },
  );
  return (request) => handle(request, undefined);
}

export function markCapturesTaken(
  context: CaptureSenderContext,
): (request: Request) => Promise<Response> {
  const { logger } = context;
  const handle = senderApi(
    context,
    (_request, { requestId, body, sender }) => {
      const json = readJsonBody(body ?? new Uint8Array(0));
      const parsed = json.ok
        ? markCapturesTakenBodySchema.safeParse(json.value)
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
          values: { 項目: "captureIds" },
        });
      }
      return Response.json({
        takenCount: context.captures.markTaken(sender, parsed.data.captureIds),
      });
    },
    {
      usedInterface: "IF-013",
      target: SENDER_TARGET,
      maxBodyBytes: TAKEN_MAX_BYTES,
    },
  );
  return (request) => handle(request, undefined);
}
