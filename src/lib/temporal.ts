import { translate as uiMessage } from "../i18n";
export type DateOrder = "year-month-day" | "day-month-year";

let dateOrder: DateOrder = "day-month-year";
const listeners = new Set<() => void>();

export function configureDateOrder(value: unknown): void {
  if (value !== "year-month-day" && value !== "day-month-year") throw new Error(uiMessage("ui-final-92f69fabeb9c"));
  if (dateOrder === value) return;
  dateOrder = value;
  listeners.forEach((listener) => listener());
}

export const getDateOrder = () => dateOrder;
export function subscribeDateOrder(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function formatTemporal(value: string, order = dateOrder): string {
  return order === "day-month-year"
    ? value.replace(/^(\d{4})-(\d{2})-(\d{2})(?=$|[T ])/u, "$3-$2-$1")
    : value;
}

export function parseTemporal(value: string, order = dateOrder): string {
  return order === "day-month-year"
    ? value.replace(/^(\d{2})-(\d{2})-(\d{4})(?=$|[T ])/u, "$3-$2-$1")
    : value;
}

export function temporalInputType(dataType: string): "date" | "datetime-local" | undefined {
  const type = dataType.trim().toLowerCase();
  if (type === "date") return "date";
  if (["datetime", "raw_datetime", "instant", "user_datetime", "timestamp", "timestamptz", "timestamp with time zone", "timestamp without time zone"].includes(type)) return "datetime-local";
  return undefined;
}

export function formatFieldValue(value: string, dataType: string): string {
  return temporalInputType(dataType) ? formatTemporal(value) : value;
}

export function formatLocalDateTime(value: string | number): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return String(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  return formatTemporal(`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`);
}

export function isCanonicalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
