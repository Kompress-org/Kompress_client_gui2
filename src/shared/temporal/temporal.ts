import { translate as uiMessage } from "@/i18n";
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

export function formatLocalDateTime(value: string | number, precision: "date" | "minute" | "second" = "second"): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return String(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  if (precision === "date") return formatTemporal(day);
  const seconds = precision === "second" ? `:${pad(date.getSeconds())}` : "";
  return formatTemporal(`${day} ${pad(date.getHours())}:${pad(date.getMinutes())}${seconds}`);
}

export { isCanonicalDate } from "./temporalCalendar.ts";
