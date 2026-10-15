export function isCanonicalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function shiftCalendarDay(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The first day of the month `months` after the month containing `value`. */
export function shiftCalendarMonth(value: string, months: number): string {
  const date = calendarDate(value);
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  return calendarValue(date);
}

/** The first day of the year containing `value`. */
export function calendarYearStart(value: string): string {
  const date = calendarDate(value);
  date.setUTCMonth(0, 1);
  return calendarValue(date);
}

/** Whole days from `start` to `end`; negative when `end` comes first. */
export function calendarDaysBetween(start: string, end: string): number {
  return (calendarDate(end).getTime() - calendarDate(start).getTime()) / 86_400_000;
}

/** The day of the year, 1 for January 1. */
export function calendarDayOfYear(value: string): number {
  return calendarDaysBetween(calendarYearStart(value), value) + 1;
}

/** Today's canonical date in an IANA time zone, or in the device's zone when none is given. */
export function calendarToday(timeZone?: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timeZone || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function calendarDate(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

export function calendarValue(date: Date): string {
  return date.toISOString().slice(0, 10);
}
