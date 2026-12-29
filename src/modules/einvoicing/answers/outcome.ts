import { translate as tr } from "@/i18n";
import type { Deciding } from "./decisions";
import { Delivery, Finding, openEntry, results, type Answers, type Entry, type Words } from "./model";

/** What became of a message to the supplier. */
export const End = {
  /** Only the decision was saved, as the person wanted. */
  Untold: "untold",
  /** The message goes out in the background and nobody knows yet how it ends. */
  Going: "going",
  Told: "told", Test: "test", Queued: "queued",
  /** The supplier does not know yet and Peppol can not help. */
  Unsupported: "unsupported", NotPeppol: "not-peppol",
  NotSent: "not-sent", Unknown: "unknown",
  /** The state at the postman is not what the person saw. */
  Changed: "changed",
} as const;
export type End = typeof End[keyof typeof End];
/** `entry` is the message, when there was one. */
export type Outcome = { end: End; entry?: Entry };

const ends: Partial<Record<Delivery, End>> = {
  [Delivery.Sent]: End.Told, [Delivery.Sandbox]: End.Test, [Delivery.Queued]: End.Queued, [Delivery.Unknown]: End.Unknown,
  [Delivery.NotSupported]: End.Unsupported, [Delivery.NotPeppol]: End.NotPeppol, [Delivery.Conflict]: End.Changed,
};
export const messageOutcome = (entry: Entry): Outcome => ({ end: ends[entry.delivery] ?? End.NotSent, entry });
/** What the supplier learns about a decision that was just saved. The decision itself stands on the page. */
export const decidedOutcome = ({ tellSupplier }: Pick<Deciding, "tellSupplier">): Outcome => ({ end: tellSupplier ? End.Going : End.Untold });

const own = (view: Answers) => view.history.filter(entry => !entry.from_postman);
/** What a person found on the postman's website about the message that was open. */
export function resolvedOutcome(before: Answers, after: Answers): Outcome | undefined {
  const open = openEntry(before);
  const entry = open && own(after)[own(before).indexOf(open)];
  if (!entry?.resolution) return undefined;
  const found = entry.resolution.finding === Finding.NotSent ? End.NotSent : entry.delivery === Delivery.Sandbox ? End.Test : End.Told;
  return { end: found, entry };
}

/** The supplier has to hear it another way. */
export function needsContact({ end }: Outcome) {
  return end === End.Unsupported || end === End.NotPeppol;
}

const texts: Record<End, string> = {
  [End.Untold]: "answer-end-untold", [End.Going]: "answer-end-going", [End.Told]: "answer-end-told", [End.Test]: "answer-end-test",
  [End.Queued]: "answer-end-queued", [End.Unsupported]: "answer-end-unsupported", [End.NotPeppol]: "answer-end-not-peppol",
  [End.NotSent]: "answer-end-not-sent", [End.Unknown]: "answer-end-unknown", [End.Changed]: "postman-answer-changed",
};
/** These already say in their own words that nothing was sent and why. */
const explained: Delivery[] = [Delivery.Unavailable, Delivery.Invalid, Delivery.BadRequest, Delivery.RateLimited];
const refused: Delivery[] = [Delivery.Forbidden, Delivery.Unauthorized, Delivery.NotFound];

export function outcomeText({ end, entry }: Outcome, words: Words) {
  const reason = end === End.NotSent && entry && !entry.resolution ? entry.delivery : undefined;
  const parts = [
    reason && explained.includes(reason) ? tr(results[reason]) : tr(texts[end], words),
    reason && refused.includes(reason) ? tr(results[reason]) : "",
  ];
  return parts.filter(Boolean).join(" ");
}
