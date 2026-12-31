import { useCallback, type DependencyList } from "react";
import { ArrowRight } from "lucide-react";
import { translate as tr } from "@/i18n";
import { modeLabel } from "@/records/components/LedgerChanges";
import type { RecordValueMode } from "@/records/lib/recordCell";
import { requestConfirm, type ConfirmRequest } from "@/shared/utils/confirmService";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { approvesReset, type OverrideResetReview } from "./overrideReset";

function ResetSide({ label, text, mode }: { label: string; text: string; mode: RecordValueMode }) {
  return (
    <dl className="min-w-0 rounded-md border px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="max-h-40 overflow-y-auto font-medium whitespace-pre-wrap tabular-nums [overflow-wrap:anywhere]">{text}</dd>
      <dd className="text-xs text-muted-foreground">{modeLabel(mode)}</dd>
    </dl>
  );
}

/** The manual value beside the one that replaces it. */
export function OverrideResetValues({ review }: { review: OverrideResetReview }) {
  return (
    <div className="space-y-2 text-sm">
      <div className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <ResetSide label={tr("override-reset-before")} text={review.before.text} mode="manual" />
        <ArrowRight className="mx-auto size-4 shrink-0 text-muted-foreground max-sm:rotate-90" aria-hidden />
        <ResetSide label={tr("override-reset-after")} text={review.after?.text ?? tr("override-reset-unknown")} mode={review.target} />
      </div>
      {review.serverCalculated && <p className="text-muted-foreground">{tr("override-reset-server-note")}</p>}
    </div>
  );
}

export function overrideResetRequest(review: OverrideResetReview): ConfirmRequest {
  const copied = review.target === "copied";
  return {
    title: copied ? tr("override-reset-copied-title", { field: review.name }) : tr("override-reset-calculated-title", { field: review.name }),
    description: copied ? tr("override-reset-copied-description") : tr("override-reset-calculated-description"),
    children: <OverrideResetValues review={review} />,
    confirmLabel: tr("override-reset-confirm"),
    cancelLabel: tr("common-cancel"),
  };
}

/**
 * Asks before a manual value is given up. `read` describes the reset as it stands now, or gives null once it
 * is no longer possible. A value that changed behind the dialog is shown again instead of being applied unseen.
 */
export async function confirmOverrideReset(read: () => OverrideResetReview | null, isCurrent: () => boolean): Promise<boolean> {
  let shown = read();
  while (shown) {
    if (!await requestConfirm(overrideResetRequest(shown)) || !isCurrent()) return false;
    const latest = read();
    if (latest && approvesReset(shown, latest)) return true;
    shown = latest;
  }
  return false;
}

/** Runs a reset after its confirmation. Changing any dependency, such as the open record, voids the question. */
export function useOverrideReset(dependencies: DependencyList) {
  const guard = useDraftAction(dependencies);
  return useCallback(
    (read: () => OverrideResetReview | null, apply: () => void) => guard((isCurrent) => confirmOverrideReset(read, isCurrent), apply),
    [guard],
  );
}
