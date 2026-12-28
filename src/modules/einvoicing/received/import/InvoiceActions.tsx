import { useState } from "react";
import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import type { ReceivedDocument } from "../../api";
import { AnswersSection } from "../../answers/AnswerHistory";
import { ApproveInvoice } from "../../answers/ApproveInvoice";
import { isGone, wordsOf, type Finding } from "../../answers/model";
import { Act, approvalOf, offers } from "../../answers/offers";
import { isFinished, outcomeText } from "../../answers/outcome";
import { RejectInvoice } from "../../answers/RejectInvoice";
import type { AnswersOf } from "../../answers/useAnswers";
import type { InvoiceFacts } from "../../answers/useInvoiceFacts";
import { ProviderApproval } from "../../postman/model";
import { SaveFiles } from "./SaveFiles";

const dialogs = { [Act.Approve]: ApproveInvoice, [Act.Reject]: RejectInvoice };

/** What can be done with the invoice besides the import: the decision and its files. */
export function InvoiceActions({ profile, item, mayAnswer, answers, facts, act, setAct }: {
  profile: string; item: ReceivedDocument; mayAnswer: boolean; answers: AnswersOf; facts: InvoiceFacts;
  /** The open dialog. The import can open the approval too. */
  act: Act | undefined; setAct: (act?: Act) => void;
}) {
  const [said, setSaid] = useState<{ text: string; tone: "success" | "warning" }>();
  const words = wordsOf(item);
  const Dialog = act && dialogs[act];
  const approval = approvalOf(item, answers.view);
  const asksResponse = !!facts.details?.asksResponse;
  const labels: Record<Act, string> = {
    // Once it is decided so, only the message is left.
    [Act.Approve]: tr(approval === ProviderApproval.Approved ? "answer-tell" : approval === ProviderApproval.Rejected ? "answer-change-approved" : "received-approve", words),
    [Act.Reject]: tr(approval === ProviderApproval.Rejected ? "answer-tell" : approval === ProviderApproval.Approved ? "answer-change-rejected" : "postman-reject", words),
  };
  // Whoever has to be answered gets the message about the decision that is already there.
  const main = approval === ProviderApproval.Pending || asksResponse && approval === ProviderApproval.Approved ? Act.Approve
    : asksResponse && approval === ProviderApproval.Rejected ? Act.Reject : undefined;
  async function find(finding: Finding) {
    setSaid(undefined);
    const outcome = await answers.record(finding);
    if (outcome) setSaid({ text: outcomeText(outcome, words), tone: isFinished(outcome) ? "success" : "warning" });
  }
  return <section className="grid min-w-0 gap-3">
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {offers(item, mayAnswer, answers.view, asksResponse).map(offer => <Button key={offer} type="button" size="sm" className="h-auto min-h-8 whitespace-normal"
        variant={offer === main ? "default" : "outline"}
        onClick={() => { setSaid(undefined); setAct(offer); }}>{labels[offer]}</Button>)}
      <SaveFiles profile={profile} item={item} />
    </div>
    {answers.view && isGone(answers.view) && <p className="text-sm">{tr("answer-gone", words)}</p>}
    {said && <FeedbackAlert tone={said.tone}>{said.text}</FeedbackAlert>}
    <AnswersSection item={item} answers={answers} mayAnswer={mayAnswer} asksResponse={asksResponse} record={find} />
    {Dialog && <Dialog key={act} {...{ profile, item, answers, facts }} done={text => { setSaid({ text, tone: "success" }); setAct(undefined); }} onClose={() => setAct(undefined)} />}
  </section>;
}
