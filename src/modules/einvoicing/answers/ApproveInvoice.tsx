import { useState } from "react";
import { translate as tr } from "@/i18n";
import { ProviderApproval } from "../postman/model";
import { AnswerFrame, titleArgs, type AnswerDialogProps } from "./AnswerFrame";
import { approvalLine } from "./AnswerHistory";
import { prepareApproval, silenceText } from "./decisions";
import { ChangedAccount, Tick } from "./InvoiceFacts";
import { wordsOf } from "./model";
import { approvalOf, isCurrent } from "./offers";

export function ApproveInvoice(props: AnswerDialogProps) {
  const { item, answers: { view }, facts } = props;
  // Once it is approved only the message is left. A colleague who approves it while the dialog is open must not set the tick.
  const [tell, setTell] = useState(() => approvalOf(item, view) === ProviderApproval.Approved ? true : undefined);
  const [verified, setVerified] = useState(false);
  const words = wordsOf(item);
  const pays = words.side === "supplier" && words.kind === "invoice" ? "yes" : "no";
  const { silence, decides, canTell, told, seen, request, missing } = prepareApproval(item, view, facts, { tell, verified });
  // Somebody was faster. Only the message can be left to do.
  const already = isCurrent(view) && approvalOf(item, view) === ProviderApproval.Approved;
  const silent = silence && silenceText(silence, decides, words);
  return <AnswerFrame {...props} title={tr("answer-approve-title", titleArgs(item))} help={tr("answer-approve-help", words)}
    label={tr(already ? "answer-tell" : "received-approve", words)} request={request} missing={missing} waiting={!facts.settled} pointless={already && !told}
    blocked={already && !canTell ? approvalLine(item, view) : !decides && silence ? silent : undefined}
    changed={facts.account && <ChangedAccount item={item} account={facts.account} help={{ vatId: facts.details?.vatId }} retry={facts.retry} verified={{ checked: verified, set: setVerified }} />}>
    {already && <p>{approvalLine(item, view)}</p>}
    {canTell && <div className="grid gap-1">
      <Tick checked={told} disabled={!decides} onChange={setTell}>{tr("answer-approve-tell", { ...words, pays })}</Tick>
      {told && <p className="pl-6 text-muted-foreground">{tr("answer-irreversible")}{seen && ` ${tr("answer-iban-seen")}`}</p>}
    </div>}
    {!already && silent && <p className="text-muted-foreground">{silent}</p>}
  </AnswerFrame>;
}
