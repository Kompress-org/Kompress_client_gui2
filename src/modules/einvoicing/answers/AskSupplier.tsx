import { useState } from "react";
import { translate as tr } from "@/i18n";
import { AnswerFrame, TextField, titleArgs, type AnswerDialogProps } from "./AnswerFrame";
import { handoverText, prepareQuestion } from "./decisions";
import { Reason, sideOf, type Subject } from "./model";
import { permits } from "./offers";
import { reasonWord, SubjectField } from "./RejectInvoice";

/** A question holds the invoice until the supplier explains it. They reply outside Peppol. */
export function AskSupplier(props: AnswerDialogProps) {
  const { item, answers: { view }, facts } = props;
  const [subject, setSubject] = useState<Subject>(Reason.Other);
  const [question, setQuestion] = useState("");
  const side = sideOf(item);
  const { message, request, missing } = prepareQuestion(item, view, subject, question);
  return <AnswerFrame {...props} title={tr("answer-ask-title", titleArgs(item))} help={tr("answer-ask-help", { side })}
    label={tr("answer-ask-send")} request={request} missing={missing} allowed={permits(view, request)}
    copy={handoverText(tr("answer-statement-asked", titleArgs(item)), reasonWord(subject), message)}>
    {facts.account && <p className="font-medium">{tr("answer-ask-iban", { side })}</p>}
    <SubjectField label={tr("answer-ask-about")} value={subject} onChange={setSubject} />
    <TextField label={tr("answer-question")} value={question} onChange={setQuestion} required />
    <p className="text-muted-foreground">{tr("answer-irreversible")}</p>
  </AnswerFrame>;
}
