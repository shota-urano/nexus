import { putEssenceAnswerBodySchema } from "../../../contracts/essence";
import type { EssenceLearning } from "../../../server/kinds/essence/learning";
import { logLevelOf } from "../../../server/shared/errors";
import type { Logger } from "../../../server/shared/logger";
import { readPageQuery } from "./content-list";
import type { ContentRouteContext } from "./content-state";
import { type DeviceApiContext, deviceApi } from "./device-api";
import { errorResponse } from "./errors";

// 本質の端末の API（DD-01 M11。DD-02 FN-031〜FN-033、3章 P01、P03、DD-04。CR-026）。
//   `listEssenceSets`  GET `/api/app/essence/sets`                     対象日の新しい順
//   `getEssenceSet`    GET `/api/app/essence/sets/{contentId}`         教材、前の答え、返った採点
//   `putEssenceAnswer` PUT `/api/app/essence/sets/{contentId}/answer`  本文 `{ "answers": [...] }`
//   `getEssenceImage`  GET `/api/app/essence/sets/{contentId}/image`   4コマの画像の中身
// 1. 3章 P01 で端末の鍵（PUT はオリジンも）を確かめる（`deviceApi`）。
// 2. 求めの形を `openapi.yaml` の形で確かめる。違えば 400 と MSG-019（DD-06 E01）。
//    GET の内容ID の形が違えば、内容が無いとして 404。
// 3. M36 で読むか残す。内容が無いか本質でなければ 404 と MSG-019（DD-06 E05）。
//    答えの問題番号が問題と合わなければ 400 と MSG-019（DD-02 FN-033）。
// 4. 失敗は 500。読む操作は MSG-019、`putEssenceAnswer` は MSG-007（DD-04 3.4）。

const ID_PATTERN = /^[1-9][0-9]*$/;

export interface EssenceLearningApiContext {
  deviceApi: DeviceApiContext;
  essence: EssenceLearning;
}

async function readContentId(
  routeContext: ContentRouteContext,
): Promise<number | null> {
  const { contentId } = await routeContext.params;
  if (!ID_PATTERN.test(contentId)) return null;
  const value = Number(contentId);
  return Number.isSafeInteger(value) ? value : null;
}

function log(
  logger: Logger,
  code: "INPUT_INVALID" | "NOT_FOUND",
  target: string,
  requestId: string,
): void {
  logger.log({
    level: logLevelOf(code),
    code,
    msg: "MSG-019",
    target,
    requestId,
  });
}

export function listEssenceSets(
  context: EssenceLearningApiContext,
): (request: Request) => Promise<Response> {
  const target = "FN-031";
  const { logger } = context.deviceApi;
  const handle = deviceApi(
    context.deviceApi,
    (request, { requestId }) => {
      const query = readPageQuery(new URL(request.url));
      if (query === null) {
        log(logger, "INPUT_INVALID", target, requestId);
        return errorResponse(400, "bad_request", "MSG-019");
      }
      return Response.json(context.essence.listSets(query));
    },
    { target },
  );
  return (request) => handle(request, undefined);
}

export function getEssenceSet(
  context: EssenceLearningApiContext,
): (request: Request, routeContext: ContentRouteContext) => Promise<Response> {
  const target = "FN-032";
  const { logger } = context.deviceApi;
  return deviceApi<ContentRouteContext>(
    context.deviceApi,
    async (_request, { requestId }, routeContext) => {
      const contentId = await readContentId(routeContext);
      if (contentId === null) {
        log(logger, "NOT_FOUND", target, requestId);
        return errorResponse(404, "not_found", "MSG-019");
      }
      return Response.json(context.essence.getSet(contentId));
    },
    { target },
  );
}

export function getEssenceImage(
  context: EssenceLearningApiContext,
): (request: Request, routeContext: ContentRouteContext) => Promise<Response> {
  const target = "FN-032";
  const { logger } = context.deviceApi;
  return deviceApi<ContentRouteContext>(
    context.deviceApi,
    async (_request, { requestId }, routeContext) => {
      const contentId = await readContentId(routeContext);
      if (contentId === null) {
        log(logger, "NOT_FOUND", target, requestId);
        return errorResponse(404, "not_found", "MSG-019");
      }
      const image = context.essence.getImage(contentId);
      // 画像は置き換わることがあるので、端末に長く残さない（届いた日の後に置き換わるのはまれ）。
      return new Response(new Uint8Array(image.data), {
        status: 200,
        headers: {
          "content-type": image.mediaType,
          "cache-control": "private, no-cache",
          "x-content-type-options": "nosniff",
        },
      });
    },
    { target },
  );
}

export function putEssenceAnswer(
  context: EssenceLearningApiContext,
): (request: Request, routeContext: ContentRouteContext) => Promise<Response> {
  const target = "FN-033";
  const { logger } = context.deviceApi;
  return deviceApi<ContentRouteContext>(
    context.deviceApi,
    async (request, { requestId }, routeContext) => {
      const contentId = await readContentId(routeContext);
      let body: unknown;
      try {
        body = JSON.parse(await request.text()) as unknown;
      } catch {
        log(logger, "INPUT_INVALID", target, requestId);
        return errorResponse(400, "bad_request", "MSG-019");
      }
      const parsed = putEssenceAnswerBodySchema.safeParse(body);
      if (contentId === null || !parsed.success) {
        log(logger, "INPUT_INVALID", target, requestId);
        return errorResponse(400, "bad_request", "MSG-019");
      }
      return Response.json(
        context.essence.putAnswer(contentId, parsed.data.answers),
      );
    },
    { target, messages: { 500: "MSG-007" } },
  );
}
