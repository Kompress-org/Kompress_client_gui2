import { useState } from "react";
import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { cn } from "@/shared/utils/utils";
import { ProviderApproval } from "../postman/model";
import { isApproved, isRejected } from "../received/state";
import { AnswerFrame, titleArgs, type AnswerDialogProps } from "./AnswerFrame";
import { PresentDecision } from "./AnswerHistory";
import { prepareApproval, silenceText } from "./decisions";
import { Tick } from "./InvoiceFacts";
import { wordsOf } from "./model";
import { mayApproveAgain } from "./offers";

export function ApproveInvoice(props: AnswerDialogProps) {
  const { item, view, facts, open } = props;
  const already = isApproved(item);
  const again = mayApproveAgain(item, facts.account);
  // Once it is approved only the message is left. The person chose it on the page, so it needs no tick. A colleague who approves it
  // while the dialog is open changes nothing about what the button does.
  const [toTell] = useState(() => already && !again);
  const onlyTells = toTell && !again;
  const [tell, setTell] = useState(false);
  // A tick for an account nobody could compare says nothing about the change that is found afterwards.
  const doubt = facts.account ? JSON.stringify(facts.account.ibans) : facts.error && "uncompared";
  const [ticked, setTicked] = useState("");
  const verified = !!doubt && ticked === doubt;
  const words = wordsOf(item);
  const pays = words.side === "supplier" && words.kind === "invoice" ? "yes" : "no";
  const { silence, told, seen, request, missing } = prepareApproval(item, view, { account: facts.account, uncompared: !!facts.error }, { tell: onlyTells || tell && !again, verified });
  const asks = !onlyTells && open > 0;
  return <AnswerFrame {...props} title={tr("answer-approve-title", titleArgs(item))} help={tr("answer-approve-help", words)}
    label={onlyTells ? tr("answer-tell", words) : isRejected(item) ? tr("answer-change-approved", words) : tr(asks ? "answer-approve-anyway" : again ? "answer-approve-again" : "received-approve")} request={request} missing={missing} waiting={!facts.settled} pointless={already && !again && !told}
    verified={{ checked: verified, set: checked => setTicked(checked && doubt || "") }}>
    <PresentDecision item={item} approval={ProviderApproval.Approved} />
    {asks && <FeedbackAlert tone="warning"><p className="font-medium">{tr("answer-approve-open", { count: open })}</p></FeedbackAlert>}
    {/* A message beside it would leave what changed as it is, so approving again comes first. */}
    {again ? null : silence ? <p className="text-muted-foreground">{silenceText(silence, words)}</p> : <div className="grid gap-1">
      {onlyTells ? <p>{tr("answer-approve-tell", { ...words, pays })}</p> : <Tick checked={told} onChange={setTell}>{tr("answer-approve-tell", { ...words, pays })}</Tick>}
      {told && <p className={cn("text-muted-foreground", !onlyTells && "pl-6")}>{tr("answer-irreversible")}{seen && ` ${tr("answer-iban-seen")}`}</p>}
    </div>}
  </AnswerFrame>;
}
