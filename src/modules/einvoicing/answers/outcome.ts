import { translate as tr } from "@/i18n";
import { ProviderApproval } from "../postman/model";
import { Delivery, Finding, openEntry, results, Status, stoppedBefore, View, wentOut, type Answers, type Entry, type Submission, type Words } from "./model";

/** How a confirmed decision or message ended. */
export const End = {
  /** Only the decision was saved, as the person wanted. */
  Untold: "untold",
  Told: "told", Test: "test", Queued: "queued",
  /** The supplier does not know yet and Peppol can not help. */
  Unsupported: "unsupported", NotPeppol: "not-peppol",
  NotSent: "not-sent", Unknown: "unknown",
  /** The postman could not be asked first, so nothing happened. */
  Stopped: "stopped",
  Changed: "changed", Unsaved: "unsaved", Uncertain: "uncertain",
} as const;
export type End = typeof End[keyof typeof End];
/** `decision` is the one that was saved with it. `entry` is the message, when there was one. */
export type Outcome = { end: End; decision: ProviderApproval; entry?: Entry };

const ends: Partial<Record<Delivery, End>> = {
  [Delivery.Sent]: End.Told, [Delivery.Sandbox]: End.Test, [Delivery.Queued]: End.Queued, [Delivery.Unknown]: End.Unknown,
  [Delivery.NotSupported]: End.Unsupported, [Delivery.NotPeppol]: End.NotPeppol, [Delivery.Conflict]: End.Changed,
};
const own = (view: Answers) => view.history.filter(entry => !entry.from_postman);

function wantedDecision(status: Status): ProviderApproval {
  return status === Status.Accepted ? ProviderApproval.Approved : status === Status.Rejected ? ProviderApproval.Rejected : ProviderApproval.Unspecified;
}

/** What became of the request, read from the answers before and after it. Undefined when there is no trace of it. */
export function outcomeOf(before: Answers, after: Answers, { answer: { status, reason_code, reason }, notifySupplier }: Submission): Outcome | undefined {
  const wanted = wantedDecision(status);
  const doubtful = after.state === View.DecisionUncertain || after.state === View.DecisionNotSaved;
  const decided = (wanted && !doubtful && after.decision.approval === wanted ? wanted : ProviderApproval.Unspecified);
  // A colleague can send another message meanwhile, so ours is the one that says what the person confirmed.
  const added = own(after).slice(own(before).length);
  const entry = added.findLast(({ answer }) => answer.status === status && answer.reason_code === reason_code && answer.reason === reason);
  if (notifySupplier && entry) {
    const saved = entry.saved_decision?.approval === wanted ? wanted : decided;
    return { end: ends[entry.delivery] ?? End.NotSent, decision: saved, entry };
  }
  const nothing = { decision: ProviderApproval.Unspecified };
  if (stoppedBefore(after)) return { ...nothing, end: End.Stopped };
  if (after.state === View.DecisionNotSaved) return { ...nothing, end: End.Unsaved };
  if (after.state === View.DecisionUncertain) return { ...nothing, end: End.Uncertain };
  if (after.state === View.Changed || (!notifySupplier && added.some(wentOut))) return { ...nothing, end: End.Changed };
  return !notifySupplier && decided && before.decision.approval !== decided ? { end: End.Untold, decision: decided } : undefined;
}

/** What a person found on the postman's website about the message that was open. */
export function resolvedOutcome(before: Answers, after: Answers): Outcome | undefined {
  const open = openEntry(before);
  const entry = open && own(after)[own(before).indexOf(open)];
  if (!entry?.resolution) return undefined;
  const wanted = wantedDecision(entry.answer.status);
  return {
    end: entry.resolution.finding === Finding.NotSent ? End.NotSent : entry.delivery === Delivery.Sandbox ? End.Test : End.Told,
    decision: wanted && after.decision.approval === wanted ? wanted : ProviderApproval.Unspecified, entry,
  };
}

/** Nothing is left to do for the person, so the dialog can close. */
export function isFinished({ end }: Outcome) {
  return end === End.Untold || end === End.Told || end === End.Test || end === End.Queued;
}
/** The supplier has to hear it another way. */
export function needsContact({ end }: Outcome) {
  return end === End.Unsupported || end === End.NotPeppol;
}

const decisions: Partial<Record<ProviderApproval, string>> = {
  [ProviderApproval.Approved]: "answer-decision-approved", [ProviderApproval.Rejected]: "answer-decision-rejected",
};
const texts: Record<End, string> = {
  [End.Untold]: "answer-end-untold", [End.Told]: "answer-end-told", [End.Test]: "answer-end-test", [End.Queued]: "answer-end-queued",
  [End.Unsupported]: "answer-end-unsupported", [End.NotPeppol]: "answer-end-not-peppol", [End.NotSent]: "answer-end-not-sent",
  [End.Unknown]: "answer-end-unknown", [End.Stopped]: "answer-end-stopped", [End.Changed]: "postman-answer-changed",
  [End.Unsaved]: "postman-decision-not-saved", [End.Uncertain]: "postman-decision-uncertain",
};
/** These already say in their own words that nothing was sent and why. */
const explained: Delivery[] = [Delivery.Unavailable, Delivery.Invalid, Delivery.BadRequest, Delivery.RateLimited];
const refused: Delivery[] = [Delivery.Forbidden, Delivery.Unauthorized, Delivery.NotFound];

export function outcomeText({ end, decision, entry }: Outcome, words: Words) {
  const reason = end === End.NotSent && entry && !entry.resolution ? entry.delivery : undefined;
  const parts = [
    decision ? tr(decisions[decision]!, words) : "",
    reason && explained.includes(reason) ? tr(results[reason]) : tr(texts[end], words),
    reason && refused.includes(reason) ? tr(results[reason]) : "",
  ];
  return parts.filter(Boolean).join(" ");
}
