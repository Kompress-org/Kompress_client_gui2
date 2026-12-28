import { useId, useState } from "react";
import { translate as tr } from "@/i18n";
import { ReceivedKind } from "../api";
import { ProviderApproval } from "../postman/model";
import { AnswerFrame, TextField, titleArgs, type AnswerDialogProps } from "./AnswerFrame";
import { handoverText, prepareMessage } from "./decisions";
import { defaultTelling, sideOf, Telling, tellings, type Subject } from "./model";
import { approvalOf, maySend, permits } from "./offers";
import { reasonWord, SubjectField } from "./RejectInvoice";

/** The remaining messages. Only what is allowed now is shown. */
export function TellSupplier(props: AnswerDialogProps) {
  const { item, answers: { view } } = props;
  const [picked, setPicked] = useState<Telling>();
  const [subject, setSubject] = useState<Subject>();
  const [text, setText] = useState("");
  const name = useId();
  const side = sideOf(item);
  const credit = item.kind === ReceivedKind.CreditNote;
  const pays = side === "supplier" && !credit ? "yes" : "no";
  const approval = approvalOf(item, view);
  const choices = tellings(status => maySend(item, view, status), approval, item.kind);
  // The state read meanwhile can take away what was picked.
  const telling = picked && choices.includes(picked) ? picked : defaultTelling(choices, approval);
  const { message, request, missing } = prepareMessage(item, view, telling, { subject, text });
  const conditional = telling === Telling.Conditional;
  const paid = telling === Telling.Paid || telling === Telling.PartlyPaid;
  const seenNote = telling === Telling.Accepted && approval !== ProviderApproval.Unspecified;
  const statement = (value: Telling) => tr(value === Telling.Paid && credit ? "answer-tell-settled" : `answer-tell-${value}`, { pays, kind: titleArgs(item).kind });
  return <AnswerFrame {...props} title={tr("answer-tell-title", titleArgs(item))} label={tr("answer-tell-send")}
    request={request} missing={missing} allowed={permits(view, request)}
    after={conditional && approval === ProviderApproval.Pending ? tr("answer-condition-known", { side }) : undefined}
    blocked={telling ? undefined : tr("answer-tell-nothing", { side })}
    copy={telling ? handoverText(tr("answer-statement-other", { ...titleArgs(item), text: statement(telling) }), conditional ? reasonWord(subject ?? null) : "", message) : ""}>
    <fieldset className="grid min-w-0 gap-1">
      <legend className="sr-only">{tr("answer-tell-title", titleArgs(item))}</legend>
      {choices.map(value => <label key={value} className="flex min-w-0 cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 has-checked:bg-muted">
        <input type="radio" name={name} className="mt-1 shrink-0 accent-primary" checked={value === telling} onChange={() => setPicked(value)} />
        {statement(value)}
      </label>)}
    </fieldset>
    {conditional && <SubjectField label={tr("postman-answer-reason")} value={subject ?? null} onChange={setSubject} />}
    <TextField label={tr(seenNote ? "answer-note-seen" : "answer-message", { side })} value={text} onChange={setText} required={conditional || telling === Telling.PartlyPaid} />
    {paid && !credit && <p>{tr("answer-tell-bank")}</p>}
    <p className="text-muted-foreground">{tr("answer-irreversible")}</p>
  </AnswerFrame>;
}
