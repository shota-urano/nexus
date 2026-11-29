import {
  vocabAnswerBodySchema,
  vocabWordInputSchema,
  vocabWordsPayloadSchema,
} from "../../../contracts/vocab";
import { logLevelOf, NexusError } from "../../../server/shared/errors";
import type { Logger } from "../../../server/shared/logger";
import type { VocabService } from "../../../server/vocab";
import { type DeviceApiContext, deviceApi } from "./device-api";
import { errorResponse } from "./errors";
import { readJsonBody, type SenderApiContext, senderApi } from "./sender-api";

// 単語帳の API（DD-01 M11。DD-02 FN-051〜FN-055、DD-04。CR-034）。
// 端末:
//   `getVocabState`     GET    `/api/app/vocab`                         覚えると復習の語
//   `listVocabWords`    GET    `/api/app/vocab/words`                   全部の語（足す・直す・消す。V2）
//   `addVocabWord`      POST   `/api/app/vocab/words`                   本人が語を足す
//   `editVocabWord`     PUT    `/api/app/vocab/words/{wordId}`          語・意味・例を直す
//   `deleteVocabWord`   DELETE `/api/app/vocab/words/{wordId}`          語を消す（答えの記録も消える）
//   `markVocabLearned`  POST   `/api/app/vocab/words/{wordId}/learned`
//   `answerVocab`       POST   `/api/app/vocab/words/{wordId}/answers`  本文 `{ grade, answer, retry }`
// 配信元 sharpen（IF-016）:
//   `listVocabWordsForSender`  GET  `/api/vocab/words`
//   `addVocabWordsFromSender`  POST `/api/vocab/words`  本文 `{ items }`（1〜50件）
// 同じ語は 409 `duplicate` と MSG-062。今の段で記録できなければ 409 `state_conflict` と MSG-063。

const ID_PATTERN = /^[1-9][0-9]*$/;
const SENDER_BODY_MAX_BYTES = 64 * 1024;

export interface VocabApiContext {
  deviceApi: DeviceApiContext;
  vocab: VocabService;
}

export interface VocabSenderContext extends SenderApiContext {
  logger: Logger;
  vocab: VocabService;
}

export interface VocabWordRouteContext {
  params: Promise<{ wordId: string }>;
}

async function readWordId(
  routeContext: VocabWordRouteContext,
): Promise<number | null> {
  const { wordId } = await routeContext.params;
  if (!ID_PATTERN.test(wordId)) return null;
  const value = Number(wordId);
  return Number.isSafeInteger(value) ? value : null;
}

async function readBody(request: Request): Promise<unknown> {
  try {
    return JSON.parse(await request.text()) as unknown;
  } catch {
    return undefined;
  }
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

// 業務の断りを応答にする。ほかの失敗は共通の扱い（P01）に任せる。
function conflictOf(error: unknown, word: string | null): Response | null {
  if (!(error instanceof NexusError)) return null;
  if (error.msg === "MSG-062") {
    return errorResponse(409, "duplicate", {
      id: "MSG-062",
      values: { 語: word ?? "" },
    });
  }
  if (error.msg === "MSG-063") {
    return errorResponse(409, "state_conflict", "MSG-063");
  }
  return null;
}

export function getVocabState(
  context: VocabApiContext,
): (request: Request) => Promise<Response> {
  const handle = deviceApi(
    context.deviceApi,
    () => Response.json(context.vocab.state()),
    { target: "FN-051" },
  );
  return (request) => handle(request, undefined);
}

export function listVocabWords(
  context: VocabApiContext,
): (request: Request) => Promise<Response> {
  const handle = deviceApi(
    context.deviceApi,
    () => Response.json({ items: context.vocab.list() }),
    { target: "FN-054" },
  );
  return (request) => handle(request, undefined);
}

export function addVocabWord(
  context: VocabApiContext,
): (request: Request) => Promise<Response> {
  const target = "FN-054";
  const { logger } = context.deviceApi;
  const handle = deviceApi(
    context.deviceApi,
    async (request, { requestId }) => {
      const parsed = vocabWordInputSchema.safeParse(await readBody(request));
      if (!parsed.success) return invalid(logger, target, requestId);
      try {
        return Response.json(context.vocab.add(parsed.data), { status: 201 });
      } catch (error) {
        const response = conflictOf(error, parsed.data.word.trim());
        if (response !== null) return response;
        throw error;
      }
    },
    { target },
  );
  return (request) => handle(request, undefined);
}

export function editVocabWord(
  context: VocabApiContext,
): (
  request: Request,
  routeContext: VocabWordRouteContext,
) => Promise<Response> {
  const target = "FN-054";
  const { logger } = context.deviceApi;
  return deviceApi<VocabWordRouteContext>(
    context.deviceApi,
    async (request, { requestId }, routeContext) => {
      const wordId = await readWordId(routeContext);
      const parsed = vocabWordInputSchema.safeParse(await readBody(request));
      if (wordId === null) return errorResponse(404, "not_found", "MSG-019");
      if (!parsed.success) return invalid(logger, target, requestId);
      try {
        return Response.json(context.vocab.edit(wordId, parsed.data));
      } catch (error) {
        const response = conflictOf(error, parsed.data.word.trim());
        if (response !== null) return response;
        throw error;
      }
    },
    { target },
  );
}

export function deleteVocabWord(
  context: VocabApiContext,
): (
  request: Request,
  routeContext: VocabWordRouteContext,
) => Promise<Response> {
  return deviceApi<VocabWordRouteContext>(
    context.deviceApi,
    async (_request, _info, routeContext) => {
      const wordId = await readWordId(routeContext);
      if (wordId === null) return errorResponse(404, "not_found", "MSG-019");
      context.vocab.remove(wordId);
      return new Response(null, { status: 204 });
    },
    { target: "FN-054" },
  );
}

export function markVocabLearned(
  context: VocabApiContext,
): (
  request: Request,
  routeContext: VocabWordRouteContext,
) => Promise<Response> {
  return deviceApi<VocabWordRouteContext>(
    context.deviceApi,
    async (_request, _info, routeContext) => {
      const wordId = await readWordId(routeContext);
      if (wordId === null) return errorResponse(404, "not_found", "MSG-019");
      try {
        return Response.json(context.vocab.markLearned(wordId));
      } catch (error) {
        const response = conflictOf(error, null);
        if (response !== null) return response;
        throw error;
      }
    },
    { target: "FN-052" },
  );
}

export function answerVocab(
  context: VocabApiContext,
): (
  request: Request,
  routeContext: VocabWordRouteContext,
) => Promise<Response> {
  const target = "FN-053";
  const { logger } = context.deviceApi;
  return deviceApi<VocabWordRouteContext>(
    context.deviceApi,
    async (request, { requestId }, routeContext) => {
      const wordId = await readWordId(routeContext);
      const parsed = vocabAnswerBodySchema.safeParse(await readBody(request));
      if (wordId === null) return errorResponse(404, "not_found", "MSG-019");
      if (!parsed.success) return invalid(logger, target, requestId);
      try {
        return Response.json(context.vocab.answer(wordId, parsed.data));
      } catch (error) {
        const response = conflictOf(error, null);
        if (response !== null) return response;
        throw error;
      }
    },
    { target },
  );
}

export function listVocabWordsForSender(
  context: VocabSenderContext,
): (request: Request) => Promise<Response> {
  const handle = senderApi(
    context,
    () =>
      Response.json({
        items: context.vocab
          .list()
          .map(({ word, meaning, example, state }) => ({
            word,
            meaning,
            example,
            state,
          })),
      }),
    { usedInterface: "IF-016", target: "FN-055" },
  );
  return (request) => handle(request, undefined);
}

export function addVocabWordsFromSender(
  context: VocabSenderContext,
): (request: Request) => Promise<Response> {
  const target = "FN-055";
  const { logger } = context;
  const handle = senderApi(
    context,
    (_request, { requestId, body }) => {
      const json = readJsonBody(body ?? new Uint8Array(0));
      const parsed = json.ok
        ? vocabWordsPayloadSchema.safeParse(json.value)
        : null;
      if (parsed === null || !parsed.success) {
        logger.log({
          level: logLevelOf("INPUT_INVALID"),
          code: "INPUT_INVALID",
          msg: "MSG-033",
          target,
          requestId,
        });
        return errorResponse(400, "bad_request", {
          id: "MSG-033",
          values: { 項目: "items" },
        });
      }
      return Response.json(context.vocab.addFromSender(parsed.data.items));
    },
    {
      usedInterface: "IF-016",
      target,
      maxBodyBytes: SENDER_BODY_MAX_BYTES,
    },
  );
  return (request) => handle(request, undefined);
}
