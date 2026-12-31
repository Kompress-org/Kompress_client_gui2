import { useLayoutEffect, useRef } from "react";
import { currentGeneration, isSwitching } from "@/connection_management/context";
import { reviewRecordSave } from "@/records/lib/saveReview";
import { translate as tr } from "@/i18n";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { requestConfirm } from "@/shared/utils/confirmService";
import { multipleResets } from "@/records/lib/overrideResets";
import { findDatesOutsidePeriod, outsideDateItems, outsidePeriodQuestion } from "./confirmDates";
import type { DateToSave } from "./datesToSave";

/** Rust identifies dates outside the period. Review them together with any bulk reset. */
export function useConfirmRecordChanges(profile: string, target: string, active: boolean) {
  const generation = currentGeneration();
  const guard = useDraftAction([profile, target, generation]);
  const visible = useRef(active);
  useLayoutEffect(() => { visible.current = active; }, [active]);
  return async (dates: readonly DateToSave[], fields: readonly string[]): Promise<number | "cancel" | null> => {
    const resets = multipleResets(fields);
    if (!dates.length && !resets.length) return null;
    let firstDate: number | undefined;
    const approved = await guard(current => reviewRecordSave(
      () => current() && generation === currentGeneration() && !isSwitching(),
      () => visible.current, resets.length > 0,
      () => findDatesOutsidePeriod(profile, dates),
      answer => {
        const outside = answer?.outside ?? [];
        firstDate = outside[0];
        return requestConfirm({
          title: tr(resets.length ? "record-reset-many-title" : "record-date-outside-period-title"),
          description: [
            resets.length > 0 && tr("record-reset-many-detail", { count: resets.length }),
            answer && outside.length > 0 && outsidePeriodQuestion(answer),
          ].filter(Boolean).join(" "),
          children: (
            <ul className="max-h-56 list-disc space-y-1 overflow-y-auto pl-5 text-sm">
              {resets.map((field, index) => <li key={`reset-${index}`}>{field}</li>)}
              {outsideDateItems(dates, outside)}
            </ul>
          ),
          confirmLabel: resets.length ? tr("record-reset-many-save", { count: resets.length }) : tr("record-date-outside-period-save"),
          destructive: resets.length > 0,
          tone: "warning",
        });
      }), () => {});
    return approved ? null : firstDate ?? "cancel";
  };
}
