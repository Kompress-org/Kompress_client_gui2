import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Code } from "@/shared/record-warnings/RecordWarnings";
import type { ReceivedDocument } from "../api";
import { Quote, titleArgs } from "./AnswerFrame";
import { CopyButton } from "./InvoiceFacts";
import { Reason, reasons, sentences, Status, wordsOf, type Entry } from "./model";
import { messageOutcome, needsContact, outcomeText } from "./outcome";
import type { InvoiceFacts } from "./useInvoiceFacts";

/** The whole message in words, to hand over another way. An approval needs none. */
export function finishedMessage(item: ReceivedDocument, { answer: { status, reason_code, reason } }: Entry) {
  if (status !== Status.Rejected) return "";
  return sentences(tr("answer-statement-rejected", titleArgs(item)), reason_code && reason_code !== Reason.Other ? tr(reasons[reason_code]) : "", reason);
}

/** The supplier did not get the message. When Peppol can not help, here is the finished text and a way to reach them. */
export function Undelivered({ item, entry, facts }: { item: ReceivedDocument; entry: Entry; facts: Pick<InvoiceFacts, "account" | "details"> }) {
  const outcome = messageOutcome(entry);
  const text = finishedMessage(item, entry);
  // Whoever changed the account or sent the invoice under another name may have written the contact too.
  const doubtful = !!facts.account || item.warnings.some(({ kind }) => kind?.ProviderWarning?.code === Code.SenderMismatch || kind?.ProviderWarning?.code === Code.IbanChanged);
  const contact = facts.details?.contact ?? [];
  return <div className="grid min-w-0 gap-3">
    <FeedbackAlert tone="warning">{outcomeText(outcome, wordsOf(item))}</FeedbackAlert>
    {needsContact(outcome) && <>
      {text && <><Quote label={tr("answer-finished")}>{text}</Quote><CopyButton text={text} label="answer-copy" /></>}
      {doubtful ? <p className="font-medium">{tr("answer-contact-known")}</p>
        : contact.length > 0 && <div><p className="text-muted-foreground">{tr("answer-contact")}</p>
          {contact.map((line, index) => <p key={index} className="select-all"><bdi>{line}</bdi></p>)}</div>}
    </>}
  </div>;
}
