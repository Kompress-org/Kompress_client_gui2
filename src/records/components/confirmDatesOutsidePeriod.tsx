import { recordsApi } from "@/records/api";
import { translate as tr } from "@/i18n";
import { formatTemporal } from "@/shared/temporal/temporal";
import { requestConfirm } from "@/shared/utils/confirmService";

/** A changed date about to be saved: the field's label and its `YYYY-MM-DD` value. */
export type DateToSave = { label: string; value: string };

/**
 * A date outside the profile's accounting period is allowed, but it is often a typo,
 * so the user confirms it before it is saved. Rust decides which dates are outside.
 * Resolves to `null` when the save may go on, otherwise to the position in `dates`
 * of the first date the user did not confirm.
 */
export async function confirmDatesOutsidePeriod(profile: string, dates: readonly DateToSave[]): Promise<number | null> {
  if (dates.length === 0) return null;
  const answer = await recordsApi.datesOutsideAccountingPeriod(profile, dates.map((date) => date.value));
  if (!answer || answer.outside.length === 0) return null;
  const confirmed = await requestConfirm({
    title: tr("record-date-outside-period-title"),
    description: tr("record-date-outside-period", { count: answer.outside.length, start: formatTemporal(answer.period_start), end: formatTemporal(answer.period_end) }),
    children: (
      <ul className="max-h-56 list-disc space-y-1 overflow-y-auto pl-5 text-sm">
        {answer.outside.map((index) => <li key={index}>{dates[index].label}: {formatTemporal(dates[index].value)}</li>)}
      </ul>
    ),
    confirmLabel: tr("record-date-outside-period-save"),
    cancelLabel: tr("common-cancel"),
    tone: "warning",
  });
  return confirmed ? null : answer.outside[0];
}
