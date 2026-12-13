import {
  DATE_PATTERN,
  thinkingAnswerBodySchema,
  thinkingRetryBodySchema,
  thinkingTimerBodySchema,
  thinkingTopicPayloadSchema,
  thinkingTurnBodySchema,
  thinkingWeaknessBodySchema,
} from "../../../contracts/thinking";
import { NexusError, logLevelOf } from "../../../server/shared/errors";
import type { Logger } from "../../../server/shared/logger";
import type { ThinkingService } from "../../../server/thinking";
import { type DeviceApiContext, deviceApi } from "./device-api";
import { errorResponse } from "./errors";
import { readJsonBody, type SenderApiContext, senderApi } from "./sender-api";

// 思考トレの API（DD-01 M11。DD-02 FN-060〜FN-064、DD-04。CR-038）。
// 配信元 sharpen:
//   `postThinkingTopic`           POST `/api/thinking/topics`         本文 `ThinkingTopicPayload`（IF-019）
//   `getThinkingRecordForSender`  GET  `/api/thinking/records/{date}`（IF-020）
// 端末:
//   `listThinking`         GET  `/api/app/thinking`
//   `getThinking`          GET  `/api/app/thinking/{date}`
//   `openThinking`         POST `/api/app/thinking/{date}/opened`
//   `putThinkingAnswer`    PUT  `/api/app/thinking/{date}/answers/{step}`  本文 `{ text, confidence }`
//   `putThinkingWeakness`  PUT  `/api/app/thinking/{date}/weakness`        本文 `{ text }`
//   `retryThinkingRun`     POST `/api/app/thinking/{date}/retry`           本文 `{ step }`
//   `postThinkingTurn`     POST `/api/app/thinking/{date}/turns`           本文 `{ text }`（壁打ち。CR-046）
//   `postThinkingTimer`    POST `/api/app/thinking/{date}/timer`           本文 `{ action }`（時計。CR-046）
// 段が違えば 409 `state_conflict`（端末は MSG-076、sharpen は MSG-075）。

export const THINKING_TOPIC_MAX_BYTES = 256 * 1024;

export interface ThinkingSenderContext extends SenderApiContext {
  logger: Logger;
  thinking: ThinkingService;
}

export interface ThinkingApiContext {
  deviceApi: DeviceApiContext;
  thinking: ThinkingService;
}

export interface ThinkingRouteContext {
  params: Promise<{ date: string }>;
}

export interface ThinkingStepRouteContext {
  params: Promise<{ date: string; step: string }>;
}

async function readBody(request: Request): Promise<unknown> {
  try {
    return JSON.parse(await request.text()) as unknown;
  } catch {
    return undefined;
  }
}

function fieldOf(path: readonly PropertyKey[]): string {
  const name = [...path].reverse().find((part) => typeof part === "string");
  return typeof name === "string" ? name : "本文";
}

function invalid(logger: Logger, target: string, requestId: string) {
  logger.log({
    level: logLevelOf("INPUT_INVALID"),
    code: "INPUT_INVALID",
    msg: "MSG-019",
    target,
    requestId,
  });
  return errorResponse(400, "bad_request", "MSG-019");
}

function notFound() {
  return errorResponse(404, "not_found", "MSG-019");
}

// 段が違う（MSG-076）を 409 にする。ほかの失敗は共通の扱い（P01）に任せる。
function conflictOf(error: unknown): Response | null {
  if (error instanceof NexusError && error.msg === "MSG-076") {
    return errorResponse(409, "state_conflict", "MSG-076");
  }
  return null;
}

export function postThinkingTopic(
  context: ThinkingSenderContext,
): (request: Request) => Promise<Response> {
  const target = "FN-060";
  const { logger } = context;
  const handle = senderApi(
    context,
    (_request, { requestId, body }) => {
      const json = readJsonBody(body ?? new Uint8Array(0));
      const parsed = json.ok
        ? thinkingTopicPayloadSchema.safeParse(json.value)
        : null;
      if (parsed === null || !parsed.success) {
        const field =
          parsed === null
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
          values: { 項目: field },
        });
      }
      try {
        return Response.json(context.thinking.receiveTopic(parsed.data));
      } catch (error) {
        if (error instanceof NexusError && error.msg === "MSG-075") {
          return errorResponse(409, "state_conflict", {
            id: "MSG-075",
            values: { 日付: parsed.data.date },
          });
        }
        throw error;
      }
    },
    {
      usedInterface: "IF-019",
      target,
      maxBodyBytes: THINKING_TOPIC_MAX_BYTES,
    },
  );
  return (request) => handle(request, undefined);
}

export function getThinkingRecordForSender(
  context: ThinkingSenderContext,
): (request: Request, routeContext: ThinkingRouteContext) => Promise<Response> {
  const target = "FN-064";
  const { logger } = context;
  return senderApi<ThinkingRouteContext>(
    context,
    async (_request, { requestId }, routeContext) => {
      const { date } = await routeContext.params;
      if (!DATE_PATTERN.test(date)) {
        logger.log({
          level: logLevelOf("INPUT_INVALID"),
          code: "INPUT_INVALID",
          msg: "MSG-033",
          target,
          requestId,
        });
        return errorResponse(400, "bad_request", {
          id: "MSG-033",
          values: { 項目: "date" },
        });
      }
      const record = context.thinking.recordForSender(date);
      if (record === null) {
        return errorResponse(404, "not_found", {
          id: "MSG-077",
          values: { 日付: date },
        });
      }
      return Response.json(record);
    },
    { usedInterface: "IF-020", target },
  );
}

export function listThinking(
  context: ThinkingApiContext,
): (request: Request) => Promise<Response> {
  const handle = deviceApi(
    context.deviceApi,
    () => Response.json(context.thinking.list()),
    { target: "FN-061" },
  );
  return (request) => handle(request, undefined);
}

export function getThinking(
  context: ThinkingApiContext,
): (request: Request, routeContext: ThinkingRouteContext) => Promise<Response> {
  return deviceApi<ThinkingRouteContext>(
    context.deviceApi,
    async (_request, _info, routeContext) => {
      const { date } = await routeContext.params;
      if (!DATE_PATTERN.test(date)) return notFound();
      return Response.json(context.thinking.get(date));
    },
    { target: "FN-061" },
  );
}

export function openThinking(
  context: ThinkingApiContext,
): (request: Request, routeContext: ThinkingRouteContext) => Promise<Response> {
  return deviceApi<ThinkingRouteContext>(
    context.deviceApi,
    async (_request, _info, routeContext) => {
      const { date } = await routeContext.params;
      if (!DATE_PATTERN.test(date)) return notFound();
      return Response.json(context.thinking.open(date));
    },
    { target: "FN-061" },
  );
}

export function putThinkingAnswer(
  context: ThinkingApiContext,
): (
  request: Request,
  routeContext: ThinkingStepRouteContext,
) => Promise<Response> {
  const target = "FN-061";
  const { logger } = context.deviceApi;
  return deviceApi<ThinkingStepRouteContext>(
    context.deviceApi,
    async (request, { requestId }, routeContext) => {
      const { date, step } = await routeContext.params;
      if (!DATE_PATTERN.test(date) || (step !== "v1" && step !== "v2")) {
        return notFound();
      }
      const parsed = thinkingAnswerBodySchema.safeParse(
        await readBody(request),
      );
      if (!parsed.success) return invalid(logger, target, requestId);
      try {
        return Response.json(
          context.thinking.lockAnswer(date, step, parsed.data),
        );
      } catch (error) {
        const response = conflictOf(error);
        if (response !== null) return response;
        throw error;
      }
    },
    {
      target,
      messages: { 500: { id: "MSG-003", values: { 操作: "確定" } } },
    },
  );
}

export function putThinkingWeakness(
  context: ThinkingApiContext,
): (request: Request, routeContext: ThinkingRouteContext) => Promise<Response> {
  const target = "FN-063";
  const { logger } = context.deviceApi;
  return deviceApi<ThinkingRouteContext>(
    context.deviceApi,
    async (request, { requestId }, routeContext) => {
      const { date } = await routeContext.params;
      if (!DATE_PATTERN.test(date)) return notFound();
      const parsed = thinkingWeaknessBodySchema.safeParse(
        await readBody(request),
      );
      if (!parsed.success) return invalid(logger, target, requestId);
      try {
        return Response.json(
          context.thinking.confirmWeakness(date, parsed.data.text),
        );
      } catch (error) {
        const response = conflictOf(error);
        if (response !== null) return response;
        throw error;
      }
    },
    {
      target,
      messages: { 500: { id: "MSG-003", values: { 操作: "確定" } } },
    },
  );
}

export function retryThinkingRun(
  context: ThinkingApiContext,
): (request: Request, routeContext: ThinkingRouteContext) => Promise<Response> {
  const target = "FN-062";
  const { logger } = context.deviceApi;
  return deviceApi<ThinkingRouteContext>(
    context.deviceApi,
    async (request, { requestId }, routeContext) => {
      const { date } = await routeContext.params;
      if (!DATE_PATTERN.test(date)) return notFound();
      const parsed = thinkingRetryBodySchema.safeParse(await readBody(request));
      if (!parsed.success) return invalid(logger, target, requestId);
      try {
        return Response.json(context.thinking.retry(date, parsed.data.step));
      } catch (error) {
        const response = conflictOf(error);
        if (response !== null) return response;
        throw error;
      }
    },
    {
      target,
      messages: { 500: { id: "MSG-003", values: { 操作: "送り直す" } } },
    },
  );
}

// 壁打ちの本人の発言（CR-046）。AI の発言を待ちに入れる。
export function postThinkingTurn(
  context: ThinkingApiContext,
): (request: Request, routeContext: ThinkingRouteContext) => Promise<Response> {
  const target = "FN-061";
  const { logger } = context.deviceApi;
  return deviceApi<ThinkingRouteContext>(
    context.deviceApi,
    async (request, { requestId }, routeContext) => {
      const { date } = await routeContext.params;
      if (!DATE_PATTERN.test(date)) return notFound();
      const parsed = thinkingTurnBodySchema.safeParse(await readBody(request));
      if (!parsed.success) return invalid(logger, target, requestId);
      try {
        return Response.json(context.thinking.postTurn(date, parsed.data.text));
      } catch (error) {
        const response = conflictOf(error);
        if (response !== null) return response;
        throw error;
      }
    },
    {
      target,
      messages: { 500: { id: "MSG-003", values: { 操作: "送信" } } },
    },
  );
}

// 時計の中断・再開・入力中の知らせ（CR-046）。
export function postThinkingTimer(
  context: ThinkingApiContext,
): (request: Request, routeContext: ThinkingRouteContext) => Promise<Response> {
  const target = "FN-061";
  const { logger } = context.deviceApi;
  return deviceApi<ThinkingRouteContext>(
    context.deviceApi,
    async (request, { requestId }, routeContext) => {
      const { date } = await routeContext.params;
      if (!DATE_PATTERN.test(date)) return notFound();
      const parsed = thinkingTimerBodySchema.safeParse(await readBody(request));
      if (!parsed.success) return invalid(logger, target, requestId);
      try {
        return Response.json(context.thinking.timer(date, parsed.data.action));
      } catch (error) {
        const response = conflictOf(error);
        if (response !== null) return response;
        throw error;
      }
    },
    {
      target,
      messages: { 500: { id: "MSG-003", values: { 操作: "操作" } } },
    },
  );
}
