import {
  ESSENCE_GRADING_MAX_BYTES,
  ESSENCE_IMAGE_MAX_BYTES,
  type EssenceForSender,
  essenceGradingPayloadSchema,
  hasImageSignature,
  isEssenceImageType,
} from "../../../server/kinds/essence/provide";
import { ESSENCE_LANE } from "../../../server/kinds/essence/ingest";
import type { Clock } from "../../../server/shared/clock";
import { daysBetween, formatDate } from "../../../server/shared/datetime";
import { logLevelOf } from "../../../server/shared/errors";
import type { Logger } from "../../../server/shared/logger";
import { errorResponse } from "./errors";
import type { DateRouteContext } from "./english-provide";
import { readJsonBody, type SenderApiContext, senderApi } from "./sender-api";

// sharpen が本質の4コマの画像と採点を送る API（DD-01 M11。DD-02 FN-029、FN-030、DD-04。CR-026）。
//   `putEssenceImage`   PUT `/api/learning/sets/{date}/image?lane=liberal`  本文は画像の中身（IF-002 3.3）
//   `putEssenceGrading` PUT `/api/learning/sets/{date}/grading`              本文は JSON（IF-006）
// 1. 本文が上限を超えたら 413 と MSG-034（P02 の入口が鍵より先に確かめる）。
//    3章 P02 で sharpen の鍵を確かめる（画像は IF-002、採点は IF-006）。通らなければ 401 と MSG-032。
// 2. 日付、`lane`、本文の形を確かめる。違えば 400 と MSG-033（項目の名前を差し込む）。
// 3. M36 で残す。その日付の本質のセットが無ければ 404 と MSG-053。採点で答えが無ければ 404 と MSG-035。
//    採点の問題番号がセットに無ければ 400 と MSG-033（項目「grades」）。
// 4. 200 で日付と受け取った日時を返す。受け取りの記録（`delivery`）は作らない（BD-06 IF-002 3.3）。

const DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

export interface EssenceSenderContext extends SenderApiContext {
  logger: Logger;
  essenceForSender: EssenceForSender;
  clock: Clock;
}

function invalid(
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

function notFound(
  logger: Logger,
  target: string,
  requestId: string,
  id: "MSG-035" | "MSG-053",
  date: string,
): Response {
  logger.log({
    level: logLevelOf("NOT_FOUND"),
    code: "NOT_FOUND",
    msg: id,
    target,
    requestId,
  });
  return errorResponse(404, "not_found", { id, values: { 日付: date } });
}

// 道の日付を日付にする。形が違えば null。
async function readDate(
  routeContext: DateRouteContext,
  clock: Clock,
): Promise<string | null> {
  const { date } = await routeContext.params;
  if (date === "today") return formatDate(clock.now());
  return DATE_PATTERN.test(date) && daysBetween(date, date) === 0 ? date : null;
}

export function putEssenceImage(
  context: EssenceSenderContext,
): (request: Request, routeContext: DateRouteContext) => Promise<Response> {
  const target = "FN-030";
  const { logger } = context;
  return senderApi<DateRouteContext>(
    context,
    async (request, { requestId, body }, routeContext) => {
      const lane = new URL(request.url).searchParams.get("lane");
      if (lane !== ESSENCE_LANE) {
        return invalid(logger, target, requestId, "lane");
      }
      const date = await readDate(routeContext, context.clock);
      if (date === null) return invalid(logger, target, requestId, "date");
      // 種類は `Content-Type` の引数を除いた値で決める（BD-06 IF-002 3.3）。
      const type = (request.headers.get("content-type") ?? "")
        .split(";")[0]
        .trim()
        .toLowerCase();
      const data = body ?? new Uint8Array(0);
      if (!isEssenceImageType(type) || !hasImageSignature(type, data)) {
        return invalid(logger, target, requestId, "image");
      }
      const outcome = context.essenceForSender.putImage(date, type, data);
      if (!outcome.ok) {
        return notFound(logger, target, requestId, "MSG-053", date);
      }
      logger.log({ level: "info", msg: "MSG-031", target, requestId });
      return Response.json({ date, receivedAt: outcome.receivedAt });
    },
    {
      usedInterface: "IF-002",
      target,
      maxBodyBytes: ESSENCE_IMAGE_MAX_BYTES,
    },
  );
}

export function putEssenceGrading(
  context: EssenceSenderContext,
): (request: Request, routeContext: DateRouteContext) => Promise<Response> {
  const target = "FN-029";
  const { logger } = context;
  return senderApi<DateRouteContext>(
    context,
    async (_request, { requestId, body }, routeContext) => {
      const date = await readDate(routeContext, context.clock);
      if (date === null) return invalid(logger, target, requestId, "date");
      const json = readJsonBody(body ?? new Uint8Array(0));
      if (!json.ok) return invalid(logger, target, requestId, "本文");
      const parsed = essenceGradingPayloadSchema.safeParse(json.value);
      if (!parsed.success) {
        const path = parsed.error.issues[0]?.path ?? [];
        const field =
          [...path].reverse().find((segment) => typeof segment === "string") ??
          "本文";
        return invalid(logger, target, requestId, String(field));
      }
      const outcome = context.essenceForSender.putGrading(
        date,
        parsed.data.grades,
      );
      if (!outcome.ok) {
        if (outcome.reason === "unknown_problem") {
          return invalid(logger, target, requestId, "grades");
        }
        return notFound(
          logger,
          target,
          requestId,
          outcome.reason === "no_answer" ? "MSG-035" : "MSG-053",
          date,
        );
      }
      logger.log({ level: "info", msg: "MSG-031", target, requestId });
      return Response.json({ date, gradedAt: outcome.gradedAt });
    },
    {
      usedInterface: "IF-006",
      target,
      maxBodyBytes: ESSENCE_GRADING_MAX_BYTES,
    },
  );
}
