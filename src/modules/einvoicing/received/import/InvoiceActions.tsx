import { useState, type ReactNode } from "react";
import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import type { ReceivedDocument } from "../../api";
import { AnswersSection } from "../../answers/AnswerHistory";
import { ApproveInvoice } from "../../answers/ApproveInvoice";
import { sideOf, type Finding } from "../../answers/model";
import { Act, approvalOf, offers } from "../../answers/offers";
import { isFinished, outcomeText } from "../../answers/outcome";
import { RejectInvoice } from "../../answers/RejectInvoice";
import type { AnswersOf } from "../../answers/useAnswers";
import type { InvoiceFacts } from "../../answers/useInvoiceFacts";
import { ProviderApproval } from "../../postman/model";
import { SaveFiles } from "./SaveFiles";

const dialogs = { [Act.Approve]: ApproveInvoice, [Act.Reject]: RejectInvoice };

/** What can be done with the invoice besides the import: the decision and its files. */
export function InvoiceActions({ profile, item, imported, mayAnswer, answers, facts, record, act, setAct }: {
  profile: string; item: ReceivedDocument; imported: boolean; mayAnswer: boolean; answers: AnswersOf; facts: InvoiceFacts; record?: ReactNode;
  /** The open dialog. The import can open the approval too. */
  act: Act | undefined; setAct: (act?: Act) => void;
}) {
  const [said, setSaid] = useState<{ text: string; tone: "success" | "warning" }>();
  const side = sideOf(item);
  const Dialog = act && dialogs[act];
  const approval = approvalOf(item, answers.view);
  const labels: Record<Act, string> = {
    [Act.Approve]: tr(approval === ProviderApproval.Rejected ? "answer-change-approved" : "received-approve"),
    [Act.Reject]: tr(approval === ProviderApproval.Approved ? "answer-change-rejected" : "postman-reject"),
  };
  async function find(finding: Finding) {
    setSaid(undefined);
    const outcome = await answers.record(finding);
    if (outcome) setSaid({ text: outcomeText(outcome, side), tone: isFinished(outcome) ? "success" : "warning" });
  }
  return <section className="grid min-w-0 gap-3">
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {offers(item, mayAnswer, answers.view).map(offer => <Button key={offer} type="button" size="sm" className="h-auto min-h-8 whitespace-normal"
        variant={offer === Act.Approve && approval === ProviderApproval.Pending ? "default" : "outline"}
        onClick={() => { setSaid(undefined); setAct(offer); }}>{labels[offer]}</Button>)}
      <SaveFiles profile={profile} item={item} />
    </div>
    {said && <FeedbackAlert tone={said.tone}>{said.text}</FeedbackAlert>}
    <AnswersSection item={item} answers={answers} mayAnswer={mayAnswer} asksResponse={!!facts.details?.asksResponse} record={find} />
    {Dialog && <Dialog key={act} {...{ profile, item, imported, answers, facts, record }} done={text => { setSaid({ text, tone: "success" }); setAct(undefined); }} onClose={() => setAct(undefined)} />}
  </section>;
}
