import { useState } from "react";
import { translate as tr } from "@/i18n";
import { ReceivedKind } from "../api";
import { ProviderApproval } from "../postman/model";
import { AnswerFrame, TextField, titleArgs, type AnswerDialogProps } from "./AnswerFrame";
import { approvalLine } from "./AnswerHistory";
import { handoverText, prepareApproval, Silence } from "./decisions";
import { ChangedAccount, Tick } from "./InvoiceFacts";
import { sideOf } from "./model";
import { approvalOf, isCurrent } from "./offers";

export function ApproveInvoice(props: AnswerDialogProps) {
  const { item, answers: { view }, facts } = props;
  const [tell, setTell] = useState<boolean>();
  const [note, setNote] = useState("");
  const [verified, setVerified] = useState(false);
  const side = sideOf(item);
  const pays = side === "supplier" && item.kind !== ReceivedKind.CreditNote ? "yes" : "no";
  const { silence, canTell, told, request, missing } = prepareApproval(item, view, facts, { tell, note, verified });
  // Somebody was faster. Only the message can be left to do.
  const already = isCurrent(view) && approvalOf(item, view) === ProviderApproval.Approved;
  return <AnswerFrame {...props} title={tr("answer-approve-title", titleArgs(item))} help={tr("answer-approve-help", { side })}
    label={tr("received-approve")} request={request} missing={missing} waiting={!facts.settled} pointless={already && !told}
    blocked={already && !canTell ? approvalLine(item, view) : undefined}
    copy={handoverText(tr("answer-statement-accepted", { ...titleArgs(item), pays }), "", note.trim())}
    changed={facts.account && <ChangedAccount item={item} account={facts.account} help={{ vatId: facts.details?.vatId }} verified={{ checked: verified, set: setVerified }} />}>
    {already && <p>{approvalLine(item, view)}</p>}
    {canTell && <div className="grid gap-1">
      <Tick checked={told} onChange={setTell}>{tr("answer-approve-tell", { side, pays })}</Tick>
      {told && <p className="pl-6 text-muted-foreground">{tr("answer-irreversible")}</p>}
    </div>}
    {!!silence && !already && <p className="text-muted-foreground">{tr(silence === Silence.NotPeppol ? "answer-end-not-peppol" : "answer-only-decision", { side })}</p>}
    <TextField label={tr(told ? "answer-note-seen" : "answer-note", { side })} value={note} onChange={setNote} />
  </AnswerFrame>;
}
