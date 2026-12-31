import { useId, useState } from "react";
import { translate as tr } from "@/i18n";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { ProviderApproval } from "../postman/model";
import { isApproved, isRejected } from "../received/state";
import { AnswerFrame, Quote, TextField, titleArgs, type AnswerDialogProps } from "./AnswerFrame";
import { PresentDecision } from "./AnswerHistory";
import { prepareRejection, silenceText } from "./decisions";
import { Tick } from "./InvoiceFacts";
import { subjects, subjectText, wordsOf, type Subject } from "./model";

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
  const { item, view, facts } = props;
  const already = isRejected(item);
  // Once it is rejected only the message is left. Whoever chose that on the page needs no tick for it.
  const [toTell] = useState(already);
  const onlyTells = toTell && already;
  const [tell, setTell] = useState(false);
  const [chosen, setChosen] = useState<Subject>();
  const [text, setText] = useState("");
  const about = wordsOf(item);
  const { silence, told, subject, words, request, missing } = prepareRejection(item, view, facts.account, { tell: onlyTells || tell, subject: chosen, text });
  return <AnswerFrame {...props} title={tr("answer-reject-title", titleArgs(item))} help={tr("answer-reject-help", about)}
    label={already ? tr("answer-tell", about) : isApproved(item) ? tr("answer-change-rejected", about) : tr("postman-reject")} request={request} missing={missing} pointless={already && !told}>
    <PresentDecision item={item} approval={ProviderApproval.Rejected} />
    {silence ? <p>{silenceText(silence, about)}</p> : !onlyTells && <Tick checked={told} onChange={setTell}>{tr("answer-tell", about)}</Tick>}
    <SubjectField value={subject} onChange={setChosen} />
    <TextField label={tr("answer-explanation")} value={text} onChange={setText} />
    {told ? <>
      {words && <Quote label={tr("answer-preview", about)}>{words}</Quote>}
      <p className="text-muted-foreground">{tr("answer-irreversible")}</p>
    </> : !silence && <p>{tr("answer-reject-silent", about)}</p>}
  </AnswerFrame>;
}
