import { useRef, useState, type ReactNode } from "react";
import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import type { RecordWarning } from "@/shared/record-warnings/RecordWarnings";
import { Button } from "@/shared/ui/button";
import { approvalNote } from "../../answers/decisions";
import { Tick } from "../../answers/InvoiceFacts";
import { wordsOf } from "../../answers/model";
import { End, outcomeText } from "../../answers/outcome";
import type { AnswersOf } from "../../answers/useAnswers";
import type { InvoiceFacts } from "../../answers/useInvoiceFacts";
import type { ReceivedDocument } from "../../api";
import { ProviderApproval } from "../../postman/model";
import { approveImported, approvesToo, Doubt, doubtOf, isTicked, offersTick } from "./afterImport";

/** `open` leads to the dialog, for an invoice the tick may not approve. */
export type Decision = { mayAnswer: boolean; answers: AnswersOf; facts: InvoiceFacts; open: () => void };
type Ended = { kind: "running" } | { kind: "approved" } | { kind: "held"; compared: boolean } | { kind: "failed"; problem: string; verified: boolean };

/**
 * The import is written first and the approval follows it, so a warning that comes up at Allow still stops the approval. Until our own
 * invoices were asked about the account the tick does nothing. While the import is `saving` it stays as it was confirmed.
 */
export function useApproveToo(item: ReceivedDocument, { mayAnswer, answers, facts, open }: Decision, saving: boolean) {
  const doubt = doubtOf(item.warnings, facts);
  const [tick, setTick] = useState<{ doubt: Doubt; ticked: boolean }>();
  // A tick speaks only about the doubt it was set for.
  const chosen = tick?.doubt === doubt ? tick.ticked : undefined;
  const ticked = facts.settled && isTicked(doubt, chosen);
  const offered = offersTick(item, mayAnswer, answers.view);
  const [ended, setEnded] = useState<Ended>();
  const confirmed = useRef<{ warnings: RecordWarning[]; doubt: Doubt; chosen?: boolean }>(undefined);
  // The write takes long and the page may learn something new meanwhile.
  const now = useRef({ item, facts });
  now.current = { item, facts };

  /** `verified` when the tick said that the new account was checked. */
  async function approve(verified: boolean) {
    const { item, facts } = now.current;
    setEnded({ kind: "running" });
    const problem = await approveImported(answers, approvalNote(verified ? facts.account ?? { ibans: item.ibans } : null));
    setEnded(problem ? { kind: "failed", problem, verified } : { kind: "approved" });
  }
  function again() {
    if (ended?.kind !== "failed") return;
    // The warning about the account can also come between two tries.
    if (!facts.settled || doubt === Doubt.Account && !ended.verified) setEnded({ kind: "held", compared: facts.settled });
    else void approve(ended.verified);
  }

  return {
    running: ended?.kind === "running",
    /** Whether the approval runs or will after the import that is being written. */
    follows: ended?.kind === "running" || saving && !!confirmed.current,
    /** What the postman and our own check said when the person confirmed the import. */
    allowing: (warnings: RecordWarning[]) => { confirmed.current = offered && ticked ? { warnings, doubt, chosen } : undefined; },
    imported() {
      if (!confirmed.current) return;
      const { warnings, doubt, chosen } = confirmed.current;
      const { item, facts } = now.current;
      if (facts.settled && approvesToo(doubt, chosen, doubtOf([...item.warnings, ...warnings], facts))) void approve(doubt === Doubt.Account);
      else setEnded({ kind: "held", compared: facts.settled });
    },
    tick: offered ? <Tick checked={ticked} disabled={!facts.settled || saving} onChange={ticked => setTick({ doubt, ticked })} className="font-medium">
      {tr(doubt === Doubt.Account ? "received-import-approve-verified" : "received-import-approve-too", wordsOf(item))}
      {!facts.settled && <span className="font-normal"> · {tr("received-import-not-compared")}</span>}
    </Tick> : undefined,
    result: ended && <Result ended={ended} item={item} again={again} open={open} />,
  };
}

export function Result({ ended, item, again, open }: { ended: Ended; item: ReceivedDocument; again: () => void; open: () => void }): ReactNode {
  if (ended.kind === "running") return <LoadingStatus label={tr("received-import-approving")} />;
  if (ended.kind === "approved") return <FeedbackAlert tone="success">{outcomeText({ end: End.Untold, decision: ProviderApproval.Approved }, wordsOf(item))}</FeedbackAlert>;
  const held = ended.kind === "held";
  // Somebody approved it in its dialog meanwhile.
  if (item.provider_approval === ProviderApproval.Approved) return null;
  return <FeedbackAlert tone="warning" descriptionClassName="grid justify-items-start gap-2">
    <p className="font-medium">{tr("received-import-unapproved")}</p>
    <p>{held ? tr(ended.compared ? "received-import-new-warning" : "received-import-held-not-compared") : ended.problem}</p>
    <Button type="button" size="sm" onClick={held ? open : again}>{tr(held ? "received-approve" : "postman-fetch-again")}</Button>
  </FeedbackAlert>;
}
