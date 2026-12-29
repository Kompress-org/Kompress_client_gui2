import { translate as tr, translateError } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import type { ReceivedDocument } from "../../api";
import { hasProblem } from "../state";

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
  const problem = hasProblem(item);
  if (!problem && !reason) return null;
  const why = item.import_error ? translateError(item.import_error) : reason && translateError(reason);
  const text = item.not_fetched ? "received-page-not-fetched" : !item.settled ? "received-page-unfinished" : "received-page-refused";
  return <FeedbackAlert tone="warning" descriptionClassName="grid justify-items-start gap-2">
    {problem ? <p className="font-medium">{tr(text)}</p> : <p className="font-medium">{why}</p>}
    {failed ? <p>{tr("received-page-failed-again", { reason: failed })}</p> : problem && why && <p>{why}</p>}
    {problem && (mayWork ? <Button size="sm" variant="outline" disabled={busy} onClick={again}>
      {tr(item.not_fetched ? "postman-fetch-again" : item.settled ? "inbox-import-again" : "postman-finish")}</Button> : <p>{tr("received-page-ask-right")}</p>)}
  </FeedbackAlert>;
}
