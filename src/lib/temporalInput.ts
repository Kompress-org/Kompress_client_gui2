import { getDateOrder, isCanonicalDate, parseTemporal, type DateOrder } from "./temporal.ts";

export type TemporalInputKind = "date" | "datetime-local";

export function temporalInputPlaceholder(kind: TemporalInputKind, order = getDateOrder()): string {
  const date = order === "day-month-year" ? "DD-MM-YYYY" : "YYYY-MM-DD";
  return kind === "date" ? date : `${date}THH:mm:ss`;
}

export function temporalInputPattern(kind: TemporalInputKind, order = getDateOrder()): string {
  const date = order === "day-month-year" ? "[0-9]{2}-[0-9]{2}-[0-9]{4}" : "[0-9]{4}-[0-9]{2}-[0-9]{2}";
  return kind === "date" ? date : `${date}[T ].+`;
}

export function temporalInputValue(text: string, kind: TemporalInputKind, order: DateOrder, min?: string | number, max?: string | number) {
  const canonical = parseTemporal(text, order);
  const valid = !text || (new RegExp(`^(?:${temporalInputPattern(kind, order)})$`).test(text)
    && isCanonicalDate(canonical.slice(0, 10))
    && (kind === "date" ? canonical.length === 10 : Number.isFinite(Date.parse(canonical)))
    && (!min || canonical >= String(min)) && (!max || canonical <= String(max)));
  return { canonical, valid };
}

// The handler receives canonical data; the DOM retains the user's draft and caret.
export function withTemporalInputValue<T extends {
  value: string;
  selectionStart: number | null;
  selectionEnd: number | null;
  setCustomValidity(message: string): void;
  setSelectionRange(start: number | null, end: number | null): void;
}>(target: T, kind: TemporalInputKind, order: DateOrder, commit: () => void, min?: string | number, max?: string | number): void {
  const text = target.value;
  const { selectionStart, selectionEnd } = target;
  const { canonical, valid } = temporalInputValue(text, kind, order, min, max);
  target.setCustomValidity(valid ? "" : temporalInputPlaceholder(kind, order));
  target.value = canonical;
  try { commit(); }
  finally {
    target.value = text;
    target.setSelectionRange(selectionStart, selectionEnd);
  }
}
