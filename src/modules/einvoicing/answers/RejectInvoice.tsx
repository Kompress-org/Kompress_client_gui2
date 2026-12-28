import { useId, useState } from "react";
import { translate as tr } from "@/i18n";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { ProviderApproval } from "../postman/model";
import { AnswerFrame, Quote, TextField, titleArgs, type AnswerDialogProps } from "./AnswerFrame";
import { approvalLine } from "./AnswerHistory";
import { prepareRejection, Silence, silenceText } from "./decisions";
import { Tick } from "./InvoiceFacts";
import { sideOf, subjects, subjectText, type Subject } from "./model";
import { approvalOf, isCurrent } from "./offers";

function SubjectField({ value, onChange }: { value: Subject | null; onChange: (subject: Subject) => void }) {
  const id = useId();
  return <div className="grid min-w-0 gap-2">
    <Label htmlFor={id}>{tr("postman-answer-reason")}</Label>
    <Select value={value === null ? "" : String(value)} onValueChange={chosen => onChange(subjects.find(subject => String(subject) === chosen)!)}>
      <SelectTrigger id={id} className="w-full min-w-0"><SelectValue placeholder={tr("postman-choose-reason")} /></SelectTrigger>
      <SelectContent className="max-h-[min(30rem,var(--radix-select-content-available-height))]">{subjects.map(subject => <SelectItem key={subject} value={String(subject)}>{subjectText(subject)}</SelectItem>)}</SelectContent>
    </Select>
  </div>;
}

export function RejectInvoice(props: AnswerDialogProps) {
  const { item, answers: { view }, facts } = props;
  const [tell, setTell] = useState(true);
  const [chosen, setChosen] = useState<Subject>();
  const [text, setText] = useState("");
  const side = sideOf(item);
  const { silence, decides, told, subject, words, request, missing } = prepareRejection(item, view, facts.account, { tell, subject: chosen, text });
  const already = isCurrent(view) && decides && approvalOf(item, view) === ProviderApproval.Rejected;
  const { kind } = titleArgs(item);
  const silent = silence && silenceText(silence, decides, { side, kind });
  return <AnswerFrame {...props} title={tr("answer-reject-title", titleArgs(item))} help={tr("answer-reject-help", { side, kind })}
    label={tr(already ? "answer-tell" : "postman-reject", { side })} request={request} missing={missing} pointless={already && !told}
    blocked={already && silence ? approvalLine(item, view) : !decides && silence ? silent : undefined}
    copy={`${tr("answer-statement-rejected", titleArgs(item))} ${words}`}>
    {already && <p>{approvalLine(item, view)}</p>}
    {decides && silence !== Silence.NotPeppol && silence !== Silence.Gone && <Tick checked={told} disabled={!!silence} onChange={setTell}>{tr("answer-tell", { side })}</Tick>}
    {silent && <p>{silent}</p>}
    <SubjectField value={subject} onChange={setChosen} />
    <TextField label={tr("answer-explanation")} value={text} onChange={setText} />
    {told ? <>
      {words && <Quote label={tr("answer-preview", { side })}>{words}</Quote>}
      <p className="text-muted-foreground">{tr("answer-irreversible")}</p>
    </> : !silence && <p>{tr("answer-reject-silent", { side })}</p>}
  </AnswerFrame>;
}
