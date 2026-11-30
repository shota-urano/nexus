import {
  BOOK_CANDIDATE_ID_PATTERN,
  BOOKS_MONTH_PATTERN,
  bookSelectionBodySchema,
  booksListPayloadSchema,
} from "../../../contracts/books";
import type { Books } from "../../../server/books";
import { failureReason } from "../../../server/ingest";
import { logLevelOf } from "../../../server/shared/errors";
import type { Logger } from "../../../server/shared/logger";
import { type DeviceApiContext, deviceApi } from "./device-api";
import { errorResponse } from "./errors";
import { readJsonBody, type SenderApiContext, senderApi } from "./sender-api";

// Books の API（DD-01 M11。DD-02 FN-057〜FN-059、DD-04。CR-036）。
// 配信元 sharpen:
//   `postBooksList`       POST `/api/books`                   本文 `BooksListPayload`（IF-017）
//   `getBooksSelections`  GET  `/api/books/{month}/selections`（IF-018）
// 端末:
//   `listBooksMonths`     GET  `/api/app/books`
//   `getBooksList`        GET  `/api/app/books/{contentId}`
//   `setBookSelection`    PUT  `/api/app/books/{contentId}/candidates/{candidateId}/selection`  本文 `{ selection }`
// - `postBooksList`: 本文が 256 KiB を超えたら 413 と MSG-034。3章 P02 で鍵を確かめる（使う連携 IF-017）。
//   形が違えば 400 と MSG-033（外れた項目の名前）で、何も残さない。失敗は 500 と MSG-071。
// - `getBooksSelections`: 月の形が違えば 400 と MSG-033（month）、月の一覧が無ければ 404 と MSG-070。

export const BOOKS_MAX_BYTES = 256 * 1024;
const ID_PATTERN = /^[1-9][0-9]*$/;

export interface BooksSenderContext extends SenderApiContext {
  logger: Logger;
  books: Books;
}

export interface BooksApiContext {
  deviceApi: DeviceApiContext;
  books: Books;
}

export interface BooksListRouteContext {
  params: Promise<{ contentId: string }>;
}

export interface BookSelectionRouteContext {
  params: Promise<{ contentId: string; candidateId: string }>;
}

export interface BooksMonthRouteContext {
  params: Promise<{ month: string }>;
}

function readId(text: string): number | null {
  if (!ID_PATTERN.test(text)) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) ? value : null;
}

function fieldOf(path: readonly PropertyKey[], message?: string): string {
  const name = [...path].reverse().find((part) => typeof part === "string");
  if (typeof name === "string" && name !== "groups") return name;
  // まとまりの全体の決まり（候補の数、`id` の重なり）は、決まりの名前を項目にする。
  if (message === "candidates" || message === "id") return message;
  return typeof name === "string" ? name : "本文";
}

async function readBody(request: Request): Promise<unknown> {
  try {
    return JSON.parse(await request.text()) as unknown;
  } catch {
    return undefined;
  }
}

function notFound(logger: Logger, target: string, requestId: string) {
  logger.log({
    level: logLevelOf("NOT_FOUND"),
    code: "NOT_FOUND",
    msg: "MSG-019",
    target,
    requestId,
  });
  return errorResponse(404, "not_found", "MSG-019");
}

export function postBooksList(
  context: BooksSenderContext,
): (request: Request) => Promise<Response> {
  const target = "FN-057";
  const { logger } = context;
  const handle = senderApi(
    context,
    (_request, { requestId, body }) => {
      const json = readJsonBody(body ?? new Uint8Array(0));
      const parsed = json.ok
        ? booksListPayloadSchema.safeParse(json.value)
        : null;
      if (parsed === null || !parsed.success) {
        const issue = parsed === null ? undefined : parsed.error.issues[0];
        const field =
          issue === undefined ? "本文" : fieldOf(issue.path, issue.message);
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
      return Response.json(context.books.receive(parsed.data));
    },
    {
      usedInterface: "IF-017",
      target,
      maxBodyBytes: BOOKS_MAX_BYTES,
      internalMessage: (error) => ({
        id: "MSG-071",
        values: { 理由: failureReason(error) },
      }),
    },
  );
  return (request) => handle(request, undefined);
}

export function getBooksSelections(
  context: BooksSenderContext,
): (
  request: Request,
  routeContext: BooksMonthRouteContext,
) => Promise<Response> {
  const target = "FN-059";
  const { logger } = context;
  return senderApi<BooksMonthRouteContext>(
    context,
    async (_request, { requestId }, routeContext) => {
      const { month } = await routeContext.params;
      if (!BOOKS_MONTH_PATTERN.test(month)) {
        logger.log({
          level: logLevelOf("INPUT_INVALID"),
          code: "INPUT_INVALID",
          msg: "MSG-033",
          target,
          requestId,
        });
        return errorResponse(400, "bad_request", {
          id: "MSG-033",
          values: { 項目: "month" },
        });
      }
      const selections = context.books.selections(month);
      if (selections === null) {
        logger.log({
          level: logLevelOf("NOT_FOUND"),
          code: "NOT_FOUND",
          msg: "MSG-070",
          target,
          requestId,
        });
        return errorResponse(404, "not_found", {
          id: "MSG-070",
          values: { 月: month },
        });
      }
      return Response.json(selections);
    },
    { usedInterface: "IF-018", target },
  );
}

export function listBooksMonths(
  context: BooksApiContext,
): (request: Request) => Promise<Response> {
  const handle = deviceApi(
    context.deviceApi,
    () => Response.json({ items: context.books.months() }),
    { target: "FN-058" },
  );
  return (request) => handle(request, undefined);
}

export function getBooksList(
  context: BooksApiContext,
): (
  request: Request,
  routeContext: BooksListRouteContext,
) => Promise<Response> {
  const target = "FN-058";
  const { logger } = context.deviceApi;
  return deviceApi<BooksListRouteContext>(
    context.deviceApi,
    async (_request, { requestId }, routeContext) => {
      const contentId = readId((await routeContext.params).contentId);
      if (contentId === null) return notFound(logger, target, requestId);
      return Response.json(context.books.get(contentId));
    },
    { target },
  );
}

export function setBookSelection(
  context: BooksApiContext,
): (
  request: Request,
  routeContext: BookSelectionRouteContext,
) => Promise<Response> {
  const target = "FN-058";
  const { logger } = context.deviceApi;
  return deviceApi<BookSelectionRouteContext>(
    context.deviceApi,
    async (request, { requestId }, routeContext) => {
      const params = await routeContext.params;
      const contentId = readId(params.contentId);
      if (
        contentId === null ||
        !BOOK_CANDIDATE_ID_PATTERN.test(params.candidateId)
      ) {
        return notFound(logger, target, requestId);
      }
      const parsed = bookSelectionBodySchema.safeParse(await readBody(request));
      if (!parsed.success) {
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
        context.books.select(
          contentId,
          params.candidateId,
          parsed.data.selection,
        ),
      );
    },
    {
      target,
      messages: { 500: { id: "MSG-003", values: { 操作: "記録" } } },
    },
  );
}
