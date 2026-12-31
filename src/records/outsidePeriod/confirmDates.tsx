import { recordsApi } from "@/records/api";
import { translate as tr } from "@/i18n";
import { formatTemporal } from "@/shared/temporal/temporal";
import { requestConfirm } from "@/shared/utils/confirmService";
import type { DateToSave } from "./datesToSave";

type OutsidePeriod = NonNullable<Awaited<ReturnType<typeof recordsApi.datesOutsideAccountingPeriod>>>;

/** Rust decides which dates are outside the period of the profile being worked in. The shared profile has none. */
export async function findDatesOutsidePeriod(profile: string, dates: readonly DateToSave[]): Promise<OutsidePeriod | null> {
  if (!dates.length || !profile || profile === "global") return null;
  return recordsApi.datesOutsideAccountingPeriod(profile, dates.map((date) => date.value));
}

export function outsidePeriodQuestion({ outside, period_start, period_end }: OutsidePeriod): string {
  return tr("record-date-outside-period", { count: outside.length, start: formatTemporal(period_start), end: formatTemporal(period_end) });
}

export function outsideDateItems(dates: readonly DateToSave[], outside: readonly number[]) {
  return outside.map((index) => <li key={index}>{dates[index].label}: {formatTemporal(dates[index].value)}</li>);
}

/** True when no date is outside the accounting period, or when the person saves them anyway. */
export async function confirmDates(profile: string, dates: readonly DateToSave[], isCurrent: () => boolean): Promise<boolean> {
  const answer = await findDatesOutsidePeriod(profile, dates);
  if (!isCurrent()) return false;
  if (!answer?.outside.length) return true;
  return await requestConfirm({
    title: tr("record-date-outside-period-title"),
    description: outsidePeriodQuestion(answer),
    children: <ul className="max-h-56 list-disc space-y-1 overflow-y-auto pl-5 text-sm">{outsideDateItems(dates, answer.outside)}</ul>,
    confirmLabel: tr("record-date-outside-period-save"),
    tone: "warning",
  }) && isCurrent();
}

/** A sentence for a dialog that already asks about `day`, or null when the day is inside the period. */
export async function outsidePeriodNote(profile: string, day: string): Promise<string | null> {
  const answer = await findDatesOutsidePeriod(profile, [{ label: "", value: day }]);
  return answer?.outside.length
    ? tr("record-date-outside-period-note", { start: formatTemporal(answer.period_start), end: formatTemporal(answer.period_end) })
    : null;
}
