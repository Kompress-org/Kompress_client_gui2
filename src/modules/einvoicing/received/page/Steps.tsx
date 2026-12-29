import { Check, TriangleAlert, X } from "lucide-react";
import { translate as tr } from "@/i18n";
import { cn } from "@/shared/utils/utils";
import type { ReceivedDocument } from "../../api";
import { hasProblem, rowState } from "../state";

const Look = { Done: "done", Now: "now", Later: "later", Refused: "refused" } as const;
type Look = typeof Look[keyof typeof Look];
const looks: Record<Look, string> = {
  [Look.Done]: "border-success-text text-success-text", [Look.Now]: "border-primary bg-primary font-medium text-primary-foreground",
  [Look.Later]: "text-muted-foreground", [Look.Refused]: "border-destructive-text text-destructive-text",
};
type Step = { look: Look; text: string };

/** How far the invoice is. Whatever a person decided is the last step, also when something is still open. */
export function stepsOf(item: ReceivedDocument, year: string, done: number, total: number): Step[] {
  const state = rowState(item, year);
  const decided = state.kind === "approved" || state.kind === "rejected";
  const linked: Step[] = total ? [{ look: done === total ? Look.Done : decided ? Look.Later : Look.Now, text: tr("received-step-linked", { done, total }) }] : [];
  return [
    { look: hasProblem(item) ? Look.Refused : Look.Done, text: tr(hasProblem(item) ? "received-step-not-received" : "received-step-received") }, ...linked,
    state.kind === "approved" ? { look: Look.Done, text: tr("received-step-approved") } : state.kind === "rejected" ? { look: Look.Refused, text: tr("received-step-rejected") }
      : { look: done === total && !hasProblem(item) ? Look.Now : Look.Later, text: tr("received-step-decide") },
  ];
}

export function Steps({ item, year, done, total }: { item: ReceivedDocument; year: string; done: number; total: number }) {
  return <ol className="flex flex-wrap items-center gap-1.5 text-sm" aria-label={tr("received-steps")}>
    {stepsOf(item, year, done, total).map(({ look, text }) => <li key={text} aria-current={look === Look.Now ? "step" : undefined}
      className={cn("inline-flex items-center gap-1 rounded-full border px-3 py-1 tabular-nums", looks[look])}>
      {look === Look.Done && <Check aria-hidden className="size-3.5" />}{look === Look.Refused && <X aria-hidden className="size-3.5" />}{text}
    </li>)}
    {item.checklist?.changed_since_decision && <li className="inline-flex items-center gap-1.5 px-1 py-1 text-warning-text"><TriangleAlert aria-hidden className="size-4" />{tr("received-changed-since")}</li>}
  </ol>;
}
