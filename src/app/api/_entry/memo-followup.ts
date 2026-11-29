import { markCapturesTakenBodySchema } from "../../../contracts/capture";
import {
  memoCandidatesPayloadSchema,
  memoRecallPayloadSchema,
  putRestatementBodySchema,
} from "../../../contracts/memo-followup";
import type {
  MemoFollowups,
  SenderOutcome,
} from "../../../server/memo-followups";
import { logLevelOf } from "../../../server/shared/errors";
import type { Logger } from "../../../server/shared/logger";
import type { ConversationRouteContext } from "./conversation";
import { type DeviceApiContext, deviceApi } from "./device-api";
import { errorResponse } from "./errors";
import { readJsonBody, type SenderApiContext, senderApi } from "./sender-api";

// メモの続きの API（DD-01 M11。DD-02 FN-045〜FN-048、DD-04。CR-032）。
// 端末:
//   `listConversationCaptures` GET `/api/app/conversations/{conversationId}/captures`  会話の中の書き残しとメモの続き
//   `putMemoRestatement` PUT `/api/app/memo-followups/{captureId}/restatement`  本文 `{ text }` か `{ noConcept: true }`
// 配信元 brain-capture（IF-014）:
//   `putMemoCandidates`          PUT  `/api/captures/{captureId}/candidates`
//   `listMemoRestatements`       GET  `/api/captures/restatements`
//   `markMemoRestatementsTaken`  POST `/api/captures/restatements/taken`
//   `putMemoRecall`              PUT  `/api/captures/{captureId}/recall`
// 本人の言い直しは AI に渡さない（NFR-016）。段が違えば 409（端末は MSG-057、配信元は MSG-058）。

const ID_PATTERN = /^[1-9][0-9]*$/;
const SENDER_BODY_MAX_BYTES = 64 * 1024;
const TAKEN_MAX_BYTES = 16 * 1024;

export interface CaptureIdRouteContext {
  params: Promise<{ captureId: string }>;
}

export interface MemoFollowupApiContext {
  deviceApi: DeviceApiContext;
  memoFollowups: MemoFollowups;
}

export interface MemoFollowupSenderContext extends SenderApiContext {
  logger: Logger;
  memoFollowups: MemoFollowups;
}

async function readCaptureId(
  routeContext: CaptureIdRouteContext,
): Promise<number | null> {
  const { captureId } = await routeContext.params;
  if (!ID_PATTERN.test(captureId)) return null;
  const value = Number(captureId);
  return Number.isSafeInteger(value) ? value : null;
}

export function listConversationCaptures(
  context: MemoFollowupApiContext,
): (
  request: Request,
  routeContext: ConversationRouteContext,
) => Promise<Response> {
  const target = "FN-045";
  const { logger } = context.deviceApi;
  return deviceApi<ConversationRouteContext>(
    context.deviceApi,
    async (_request, { requestId }, routeContext) => {
      const { conversationId: text } = await routeContext.params;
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
      return Response.json({
        items: context.memoFollowups.listForConversation(value),
      });
    },
    { target },
  );
}

export function putMemoRestatement(
  context: MemoFollowupApiContext,
): (
  request: Request,
  routeContext: CaptureIdRouteContext,
) => Promise<Response> {
  const target = "FN-046";
  const { logger } = context.deviceApi;
  return deviceApi<CaptureIdRouteContext>(
    context.deviceApi,
    async (request, { requestId }, routeContext) => {
      const captureId = await readCaptureId(routeContext);
      let body: unknown;
      try {
        body = JSON.parse(await request.text()) as unknown;
      } catch {
        body = undefined;
      }
      const parsed = putRestatementBodySchema.safeParse(body);
      if (captureId === null || !parsed.success) {
        logger.log({
          level: logLevelOf("INPUT_INVALID"),
          code: "INPUT_INVALID",
          msg: "MSG-019",
          target,
          requestId,
        });
        return errorResponse(400, "bad_request", "MSG-019");
      }
      return Response.json(
        context.memoFollowups.restate(captureId, parsed.data),
      );
    },
    { target },
  );
}

function senderInvalid(
  logger: Logger,
  target: string,
  requestId: string,
  field: string,
): Response {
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

function fieldOf(path: readonly PropertyKey[]): string {
  const name = [...path].reverse().find((part) => typeof part === "string");
  return typeof name === "string" ? name : "本文";
}

function outcomeResponse(
  logger: Logger,
  target: string,
  requestId: string,
  captureId: number,
  outcome: SenderOutcome,
): Response {
  if (outcome.ok) {
    return Response.json({
      captureId: outcome.captureId,
      state: outcome.state,
    });
  }
  if (outcome.reason === "draft_without_concept") {
    return senderInvalid(logger, target, requestId, "draftMd");
  }
  const notFound = outcome.reason === "not_found";
  const id = notFound ? "MSG-059" : "MSG-058";
  logger.log({
    level: logLevelOf(notFound ? "NOT_FOUND" : "STATE_CONFLICT"),
    code: notFound ? "NOT_FOUND" : "STATE_CONFLICT",
    msg: id,
    target,
    requestId,
  });
  return errorResponse(
    notFound ? 404 : 409,
    notFound ? "not_found" : "state_conflict",
    { id, values: { 番号: captureId } },
  );
}

function putToMemo(
  context: MemoFollowupSenderContext,
  kind: "candidates" | "recall",
): (
  request: Request,
  routeContext: CaptureIdRouteContext,
) => Promise<Response> {
  const target = "FN-047";
  const { logger } = context;
  return senderApi<CaptureIdRouteContext>(
    context,
    async (_request, { requestId, body }, routeContext) => {
      const captureId = await readCaptureId(routeContext);
      if (captureId === null) {
        return senderInvalid(logger, target, requestId, "captureId");
      }
      const json = readJsonBody(body ?? new Uint8Array(0));
      if (!json.ok) return senderInvalid(logger, target, requestId, "本文");
      if (kind === "candidates") {
        const parsed = memoCandidatesPayloadSchema.safeParse(json.value);
        if (!parsed.success) {
          return senderInvalid(
            logger,
            target,
            requestId,
            fieldOf(parsed.error.issues[0]?.path ?? []),
          );
        }
        return outcomeResponse(
          logger,
          target,
          requestId,
          captureId,
          context.memoFollowups.putCandidates(
            captureId,
            parsed.data.candidates,
          ),
        );
      }
      const parsed = memoRecallPayloadSchema.safeParse(json.value);
      if (!parsed.success) {
        return senderInvalid(
          logger,
          target,
          requestId,
          fieldOf(parsed.error.issues[0]?.path ?? []),
        );
      }
      return outcomeResponse(
        logger,
        target,
        requestId,
        captureId,
        context.memoFollowups.putRecall(
          captureId,
          parsed.data.recalls,
          parsed.data.draftMd,
        ),
      );
    },
    {
      usedInterface: "IF-014",
      target,
      maxBodyBytes: SENDER_BODY_MAX_BYTES,
    },
  );
}

export const putMemoCandidates = (context: MemoFollowupSenderContext) =>
  putToMemo(context, "candidates");
export const putMemoRecall = (context: MemoFollowupSenderContext) =>
  putToMemo(context, "recall");

export function listMemoRestatements(
  context: MemoFollowupSenderContext,
): (request: Request) => Promise<Response> {
  const handle = senderApi(
    context,
    () => Response.json({ items: context.memoFollowups.listRestatements() }),
    { usedInterface: "IF-014", target: "FN-048" },
  );
  return (request) => handle(request, undefined);
}

export function markMemoRestatementsTaken(
  context: MemoFollowupSenderContext,
): (request: Request) => Promise<Response> {
  const target = "FN-048";
  const { logger } = context;
  const handle = senderApi(
    context,
    (_request, { requestId, body }) => {
      const json = readJsonBody(body ?? new Uint8Array(0));
      const parsed = json.ok
        ? markCapturesTakenBodySchema.safeParse(json.value)
        : null;
      if (parsed === null || !parsed.success) {
        return senderInvalid(logger, target, requestId, "captureIds");
      }
      return Response.json({
        takenCount: context.memoFollowups.markRestatementsTaken(
          parsed.data.captureIds,
        ),
      });
    },
    { usedInterface: "IF-014", target, maxBodyBytes: TAKEN_MAX_BYTES },
  );
  return (request) => handle(request, undefined);
}
