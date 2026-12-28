import { useRef, useState, type ReactNode } from "react";
import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import type { RecordWarning } from "@/shared/record-warnings/RecordWarnings";
import { Button } from "@/shared/ui/button";
import { approvalNote } from "../../answers/decisions";
import { Tick } from "../../answers/InvoiceFacts";
import { sideOf } from "../../answers/model";
import { End, outcomeText } from "../../answers/outcome";
import type { AnswersOf } from "../../answers/useAnswers";
import type { InvoiceFacts } from "../../answers/useInvoiceFacts";
import type { ReceivedDocument } from "../../api";
import { ProviderApproval } from "../../postman/model";
import { approveImported, approvesToo, Doubt, doubtOf, isTicked, offersTick } from "./afterImport";

/** `open` leads to the dialog, for an invoice the tick may not approve. */
export type Decision = { mayAnswer: boolean; answers: AnswersOf; facts: InvoiceFacts; open: () => void };
type Ended = { kind: "running" } | { kind: "approved" } | { kind: "held" } | { kind: "failed"; problem: string; verified: boolean };

/** The import is written first and the approval follows it, so a warning that comes up at Allow still stops the approval. */
export function useApproveToo(item: ReceivedDocument, { mayAnswer, answers, facts, open }: Decision) {
  const known = doubtOf(item.warnings, facts.account);
  // Until our own invoices were asked about the account, one tick does not approve by itself.
  const doubt = known === Doubt.None && !facts.settled ? Doubt.Some : known;
  const [tick, setTick] = useState<{ doubt: Doubt; ticked: boolean }>();
  // A tick speaks only about the doubt it was set for.
  const ticked = tick?.doubt === doubt ? tick.ticked : undefined;
  const atAllow = useRef<RecordWarning[]>([]);
  const [ended, setEnded] = useState<Ended>();
  const offered = offersTick(item, mayAnswer);

  /** `verified` when the tick said that the new account was checked. */
  async function approve(verified: boolean) {
    setEnded({ kind: "running" });
    const problem = await approveImported(answers, approvalNote(verified ? facts.account ?? { ibans: item.ibans } : null, ""));
    setEnded(problem ? { kind: "failed", problem, verified } : { kind: "approved" });
  }
  function again() {
    if (ended?.kind !== "failed") return;
    // The warning about the account can also come between two tries.
    if (known === Doubt.Account && !ended.verified) setEnded({ kind: "held" });
    else void approve(ended.verified);
  }

  return {
    running: ended?.kind === "running",
    /** What the postman and our own check said when the person confirmed the import. */
    allowing: (warnings: RecordWarning[]) => { atAllow.current = warnings; },
    imported() {
      if (!offered || !isTicked(doubt, ticked)) return;
      if (approvesToo(doubt, ticked, doubtOf([...item.warnings, ...atAllow.current], facts.account))) void approve(doubt === Doubt.Account);
      else setEnded({ kind: "held" });
    },
    tick: offered ? <Tick checked={isTicked(doubt, ticked)} onChange={ticked => setTick({ doubt, ticked })} className="font-medium">
      {tr(doubt === Doubt.Account ? "received-import-approve-verified" : "received-import-approve-too")}
    </Tick> : undefined,
    result: ended && <Result ended={ended} item={item} again={again} open={open} />,
  };
}

export function Result({ ended, item, again, open }: { ended: Ended; item: ReceivedDocument; again: () => void; open: () => void }): ReactNode {
  if (ended.kind === "running") return <LoadingStatus label={tr("received-import-approving")} />;
  if (ended.kind === "approved") return <FeedbackAlert tone="success">{outcomeText({ end: End.Untold, decision: ProviderApproval.Approved }, sideOf(item))}</FeedbackAlert>;
  const held = ended.kind === "held";
  // Somebody approved it in its dialog meanwhile.
  if (item.provider_approval === ProviderApproval.Approved) return null;
  return <FeedbackAlert tone="warning" descriptionClassName="grid justify-items-start gap-2">
    <p className="font-medium">{tr("received-import-unapproved")}</p>
    <p>{held ? tr("received-import-new-warning") : ended.problem}</p>
    <Button type="button" size="sm" onClick={held ? open : again}>{tr(held ? "received-approve" : "postman-fetch-again")}</Button>
  </FeedbackAlert>;
}
