export function shiftCalendarDay(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function calendarDate(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

export function calendarValue(date: Date): string {
  return date.toISOString().slice(0, 10);
}
