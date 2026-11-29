import {
  addVocabWordsFromSender,
  listVocabWordsForSender,
} from "../../_entry/vocab";
import { webContext } from "../../_entry/web-context";

// sharpen の単語の道 GET・POST `/api/vocab/words`（DD-04 `listVocabWordsForSender`、
// `addVocabWordsFromSender`。IF-016。CR-034）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  const { logger, senderKeys, vocab } = webContext();
  return listVocabWordsForSender({ logger, senderKeys, vocab })(request);
}

export function POST(request: Request): Promise<Response> {
  const { logger, senderKeys, vocab } = webContext();
  return addVocabWordsFromSender({ logger, senderKeys, vocab })(request);
}
