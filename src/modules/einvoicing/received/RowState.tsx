import { TriangleAlert } from "lucide-react";
import { translate as tr } from "@/i18n";
import { RecordWarnings } from "@/shared/record-warnings/RecordWarnings";
import { Badge } from "@/shared/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { cn } from "@/shared/utils/utils";
import type { ReceivedDocument } from "../api";
import { sideOf } from "../answers/model";
import { waitsForSupplier } from "../answers/offers";
import { Label, labels, type RowState } from "./state";

const danger = "border-destructive-text bg-destructive-surface text-destructive-surface-foreground";
const warning = "border-warning-text bg-warning-surface text-warning-surface-foreground";
const notice = "border-border text-foreground";

const stateClass: Record<RowState["kind"], string> = {
  problem: "text-destructive-text", rejected: "text-destructive-text", approve: "text-warning-text", import: "text-primary-text",
  partial: "text-warning-text", imported: "text-success-text", approved: "text-success-text", received: "text-muted-foreground",
};

export function stateText(state: RowState) {
  if (state.kind === "partial") return tr("received-state-partial", { part: state.part, total: state.total });
  if ((state.kind === "imported" || state.kind === "import") && state.year) return tr(`received-state-${state.kind}-year`, { year: state.year });
  return tr(`received-state-${state.kind}`);
}

/** Plain text with a dot, so it is not taken for one of the buttons around it. */
export function StateText({ state }: { state: RowState }) {
  return <span className={cn("inline-flex items-baseline gap-1.5 font-medium before:size-2 before:shrink-0 before:rounded-full before:bg-current", stateClass[state.kind])}>{stateText(state)}</span>;
}

const labelClass: Record<Label, string> = {
  [Label.IbanChanged]: danger, [Label.SenderDiffers]: danger, [Label.Similar]: warning, [Label.NewSupplier]: notice, [Label.Other]: notice,
};

/** Short labels of what the postman or our own check noticed. Each one opens its explanation. A sent question needs none. */
export function RowLabels({ profile, item }: { profile: string; item: ReceivedDocument }) {
  return <>{waitsForSupplier(item) && <Badge variant="outline" className={notice}>{tr("answer-waiting", { side: sideOf(item) })}</Badge>}
  {labels(item).map(({ label, warnings }) => <Popover key={label}>
    <PopoverTrigger asChild>
      <Badge asChild variant="outline" className={cn("cursor-pointer hover:underline", labelClass[label])}>
        <button type="button">{labelClass[label] !== notice && <TriangleAlert aria-hidden />}{tr(`received-label-${label}`)}</button>
      </Badge>
    </PopoverTrigger>
    <PopoverContent align="start" collisionPadding={8} aria-label={tr(`received-label-${label}`)} className="w-96 max-w-[calc(100vw-1rem)]">
      <RecordWarnings profile={profile} warnings={warnings} />
    </PopoverContent>
  </Popover>)}</>;
}
