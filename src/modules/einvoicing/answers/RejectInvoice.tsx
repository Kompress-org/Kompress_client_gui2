import { useId, useState } from "react";
import { translate as tr } from "@/i18n";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { ProviderApproval } from "../postman/model";
import { AnswerFrame, Quote, TextField, titleArgs, type AnswerDialogProps } from "./AnswerFrame";
import { approvalLine } from "./AnswerHistory";
import { handoverText, prepareRejection, Silence } from "./decisions";
import { Tick } from "./InvoiceFacts";
import { DoubtfulIban, Reason, sideOf, subjects, subjectText, wantedChoices, type Subject, type Wanted } from "./model";
import { approvalOf, isCurrent } from "./offers";

const silenceTexts = {
  [Silence.AlreadyAccepted]: "answer-reject-accepted", [Silence.NotPeppol]: "answer-end-not-peppol", [Silence.AlreadyAnswered]: "answer-only-decision",
};

/** What a message is about, in words. */
export function SubjectField({ label, value, onChange }: { label: string; value: Subject | null; onChange: (subject: Subject) => void }) {
  const id = useId();
  return <div className="grid min-w-0 gap-2">
    <Label htmlFor={id}>{label}</Label>
    <Select value={value === null ? "" : String(value)} onValueChange={chosen => onChange(subjects.find(subject => String(subject) === chosen)!)}>
      <SelectTrigger id={id} className="w-full min-w-0"><SelectValue placeholder={tr("postman-choose-reason")} /></SelectTrigger>
      <SelectContent className="max-h-[min(30rem,var(--radix-select-content-available-height))]">{subjects.map(subject => <SelectItem key={subject} value={String(subject)}>{subjectText(subject)}</SelectItem>)}</SelectContent>
    </Select>
  </div>;
}

/** The reason as a word of its own, unless it already stands in the message. */
export const reasonWord = (subject: Subject | null) => subject && subject !== DoubtfulIban && subject !== Reason.Other ? subjectText(subject) : "";

export function RejectInvoice(props: AnswerDialogProps) {
  const { item, answers: { view }, facts, record } = props;
  const [tell, setTell] = useState(true);
  const [note, setNote] = useState("");
  const [subject, setSubject] = useState<Subject>();
  const [wanted, setWanted] = useState<Wanted>();
  const [text, setText] = useState("");
  const wantedId = useId();
  const side = sideOf(item);
  const { silence, decides, told, message, request, missing, ...chosen } = prepareRejection(item, view, facts.account, { tell, note, subject, wanted, text });
  const reason = reasonWord(chosen.subject);
  const already = isCurrent(view) && decides && approvalOf(item, view) === ProviderApproval.Rejected;
  return <AnswerFrame {...props} title={tr("answer-reject-title", titleArgs(item))} help={tr("answer-reject-help", { side, kind: titleArgs(item).kind })}
    label={tr("postman-reject")} request={request} missing={missing} pointless={already && !told}
    blocked={already && silence ? approvalLine(item, view) : undefined}
    copy={handoverText(tr("answer-statement-rejected", titleArgs(item)), reason, message)}>
    {already && <p>{approvalLine(item, view)}</p>}
    {decides && silence !== Silence.NotPeppol && <div className="grid gap-1">
      <Tick checked={told} disabled={!!silence} onChange={setTell}>{tr("answer-tell", { side })}</Tick>
    </div>}
    {!!silence && <p>{tr(silenceTexts[silence], { side })}</p>}
    {told ? <>
      <SubjectField label={tr("postman-answer-reason")} value={chosen.subject} onChange={setSubject} />
      <div className="grid min-w-0 gap-2">
        <Label htmlFor={wantedId}>{tr("answer-wanted")}</Label>
        <Select value={chosen.wanted} onValueChange={value => setWanted(value as Wanted)}>
          <SelectTrigger id={wantedId} className="w-full min-w-0"><SelectValue /></SelectTrigger>
          <SelectContent>{wantedChoices(item.kind).map(value => <SelectItem key={value} value={value}>{tr(`answer-wanted-${value}`)}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <TextField label={tr("answer-message")} value={text} onChange={setText} />
      {(reason || message) && <Quote label={tr("answer-preview", { side })}>{[reason && `${reason}.`, message].filter(Boolean).join(" ")}</Quote>}
      <p className="text-muted-foreground">{tr("answer-irreversible")}</p>
    </> : <>
      <TextField label={tr("answer-note")} value={note} onChange={setNote} />
      {!silence && <p>{tr("answer-reject-silent", { side })}</p>}
    </>}
    {record && <div className="flex flex-wrap items-center gap-x-3"><span>{tr("answer-record-stays")}</span>{record}</div>}
  </AnswerFrame>;
}
