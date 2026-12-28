import { recordsApi } from "@/records/api";
import { translate as tr } from "@/i18n";
import { formatTemporal } from "@/shared/temporal/temporal";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { requestConfirm } from "@/shared/utils/confirmService";
import { multipleResets } from "@/records/lib/overrideResets";

/** A changed date about to be saved: the field's label and its `YYYY-MM-DD` value. */
export type DateToSave = { label: string; value: string };

/** Rust identifies dates outside the period. Review them together with any bulk reset. */
export function useConfirmRecordChanges(profile: string, target: string, active: boolean) {
  const guard = useDraftAction([profile, target, active]);
  return async (dates: readonly DateToSave[], fields: readonly string[]): Promise<number | "cancel" | null> => {
    const resets = multipleResets(fields);
    if (!dates.length && !resets.length) return null;
    let firstDate: number | undefined;
    const approved = await guard(async () => {
      const answer = dates.length ? await recordsApi.datesOutsideAccountingPeriod(profile, dates.map(date => date.value)) : null;
      const outside = answer?.outside ?? [];
      if (!outside.length && !resets.length) return true;
      firstDate = outside[0];
      return requestConfirm({
        title: tr(resets.length ? "record-reset-many-title" : "record-date-outside-period-title"),
        description: [
          resets.length > 0 && tr("record-reset-many-detail", { count: resets.length }),
          answer && outside.length > 0 && tr("record-date-outside-period", { count: outside.length, start: formatTemporal(answer.period_start), end: formatTemporal(answer.period_end) }),
        ].filter(Boolean).join(" "),
        children: (
          <ul className="max-h-56 list-disc space-y-1 overflow-y-auto pl-5 text-sm">
            {resets.map((field, index) => <li key={`reset-${index}`}>{field}</li>)}
            {outside.map(index => <li key={index}>{dates[index].label}: {formatTemporal(dates[index].value)}</li>)}
          </ul>
        ),
        confirmLabel: resets.length ? tr("record-reset-many-save", { count: resets.length }) : tr("record-date-outside-period-save"),
        destructive: resets.length > 0,
        tone: "warning",
      });
    }, () => {});
    return approved ? null : firstDate ?? "cancel";
  };
}
