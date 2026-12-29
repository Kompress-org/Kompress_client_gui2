import { translate as tr, translateSystemMessage } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import type { ReceivedDocument } from "../../api";
import { hasProblem, isDeleted } from "../state";

/** Why the invoice has nothing to tick yet and the way to bring it here again. A decision does not depend on it. */
export function NotReceived({ item, reason, mayWork, busy, failed, again }: {
  item: ReceivedDocument;
  /** What the server says about a document that has no items. */
  reason: string;
  mayWork: boolean; busy: boolean;
  /** Why the last try did not help. */
  failed: string;
  again: () => void;
}) {
  if (!hasProblem(item) && !reason) return null;
  const deleted = isDeleted(item);
  const why = !deleted && translateSystemMessage(item.import_error || reason);
  const text = item.not_fetched ? "received-page-not-fetched" : !item.settled ? "received-page-unfinished" : deleted ? "received-deleted" : "received-page-refused";
  return <FeedbackAlert tone="warning" descriptionClassName="grid justify-items-start gap-2">
    <p className="font-medium">{tr(text)}</p>
    {failed ? <p>{tr("received-page-failed-again", { reason: failed })}</p> : why && <p>{why}</p>}
    {mayWork && <Button size="sm" variant="outline" disabled={busy} onClick={again}>
      {tr(item.not_fetched ? "postman-fetch-again" : item.settled ? "inbox-import-again" : "postman-finish")}</Button>}
  </FeedbackAlert>;
}
