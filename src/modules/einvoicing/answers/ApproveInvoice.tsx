import { useState } from "react";
import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { isApproved } from "../received/state";
import { AnswerFrame, titleArgs, type AnswerDialogProps } from "./AnswerFrame";
import { decisionLine } from "./AnswerHistory";
import { prepareApproval, silenceText } from "./decisions";
import { ChangedAccount, Tick } from "./InvoiceFacts";
import { wordsOf } from "./model";

export function ApproveInvoice(props: AnswerDialogProps) {
  const { item, view, facts, open } = props;
  const already = isApproved(item);
  // Once it is approved only the message is left, unless something changed since.
  const onlyTells = already && !item.checklist?.changed_since_decision;
  // A colleague who approves it while the dialog is open must not set the tick.
  const [tell, setTell] = useState(() => onlyTells || undefined);
  const [verified, setVerified] = useState(false);
  const words = wordsOf(item);
  const pays = words.side === "supplier" && words.kind === "invoice" ? "yes" : "no";
  const { silence, told, seen, request, missing } = prepareApproval(item, view, facts, { tell, verified });
  const asks = !onlyTells && open > 0;
  return <AnswerFrame {...props} title={tr("answer-approve-title", titleArgs(item))} help={tr("answer-approve-help", words)}
    label={onlyTells ? tr("answer-tell", words) : tr(asks ? "answer-approve-anyway" : already ? "answer-approve-again" : "received-approve")} request={request} missing={missing} waiting={!facts.settled} pointless={onlyTells && !told}
    changed={facts.account && <ChangedAccount item={item} account={facts.account} help={{ vatId: facts.details?.vatId }} verified={{ checked: verified, set: setVerified }} />}>
    {already && <p>{decisionLine(item)}</p>}
    {asks && <FeedbackAlert tone="warning"><p className="font-medium">{tr("answer-approve-open", { count: open })}</p></FeedbackAlert>}
    {silence ? <p className="text-muted-foreground">{silenceText(silence, words)}</p> : <div className="grid gap-1">
      <Tick checked={told} onChange={setTell}>{tr("answer-approve-tell", { ...words, pays })}</Tick>
      {told && <p className="pl-6 text-muted-foreground">{tr("answer-irreversible")}{seen && ` ${tr("answer-iban-seen")}`}</p>}
    </div>}
  </AnswerFrame>;
}
