import { translate as tr } from "@/i18n";
// Port of `client/src/pages/forms/behaviour.rs` + `client/src/config/form_navigation.rs`
// Keeps the same semantics so a new-row carries exactly what the TUI does.

export type FieldBehaviour = "unset" | "copy" | "sticky" | "+1" | "today" | "clear";

export const ALL_FIELD_BEHAVIOURS: FieldBehaviour[] = ["unset", "copy", "sticky", "+1", "today", "clear"];

export function parseFieldBehaviour(value: string): FieldBehaviour | null {
  if ((ALL_FIELD_BEHAVIOURS as string[]).includes(value)) return value as FieldBehaviour;
  return null;
}

export function describeFieldBehaviour(b: FieldBehaviour): string {
  switch (b) {
    case "unset": return tr("ui-nothing-opt-the-field-out-of-a-rule");
    case "copy": return tr("ui-the-value-from-the-last-saved-row");
    case "sticky": return tr("ui-the-value-you-last-typed-in-this-field-on-any-row");
    case "+1": return tr("ui-the-copied-value-trailing-number-raised-by-one");
    case "today": return tr("ui-today-s-date-written-the-way-the-field-displays-it");
    case "clear": return tr("ui-empty-even-where-a-new-row-installs-a-default");
  }
}

// ── cursor policy ──────────────────────────────────────────────────────────
export type FormCursorRowKeyword = "preserve" | "start" | "end";
export type FormCursorColumnKeyword = "preserve" | "start" | "end";

export type FormCursorRowPlacement =
  | { kind: "keyword"; keyword: FormCursorRowKeyword }
  | { kind: "field"; field: string };

export type FormCursorColumnPlacement =
  | { kind: "keyword"; keyword: FormCursorColumnKeyword }
  | { kind: "column"; column: number };

export type FormCursorPolicy = {
  row: FormCursorRowPlacement;
  column: FormCursorColumnPlacement;
};

export const DEFAULT_CURSOR_POLICY: FormCursorPolicy = {
  row: { kind: "keyword", keyword: "start" },
  column: { kind: "keyword", keyword: "start" },
};

export type TableBehaviour = {
  cursor?: FormCursorPolicy;
  fields: Record<string, FieldBehaviour>;
};

export type FormNavigationConfig = {
  cursor: FormCursorPolicy;
  tables: Record<string, TableBehaviour>; // key = "profile/table"
};

export function defaultFormNavigationConfig(): FormNavigationConfig {
  return { cursor: { ...DEFAULT_CURSOR_POLICY }, tables: {} };
}

export function cursorForTable(config: FormNavigationConfig, path: string): FormCursorPolicy {
  return config.tables[path]?.cursor ?? config.cursor;
}

export function fieldsForTable(config: FormNavigationConfig, path: string): Record<string, FieldBehaviour> {
  return config.tables[path]?.fields ?? {};
}

export function setFieldForTable(
  config: FormNavigationConfig,
  path: string,
  dataKey: string,
  behaviour: FieldBehaviour | null,
): void {
  const tbl = (config.tables[path] ??= { fields: {} });
  if (behaviour === null || behaviour === "unset") {
    delete tbl.fields[dataKey];
  } else {
    tbl.fields[dataKey] = behaviour;
  }
  if (!tbl.cursor && Object.keys(tbl.fields).length === 0) delete config.tables[path];
}

export function clearFieldsForTable(config: FormNavigationConfig, path: string): void {
  const tbl = config.tables[path];
  if (!tbl) return;
  tbl.fields = {};
  if (!tbl.cursor) delete config.tables[path];
}

// ── new-row resolver (behaviour.rs) ──────────────────────────────────────

export type NewRowField = {
  dataKey: string;
  current: string; // value already in the blank row (filter-locked / default)
  writable: boolean; // false for computed / filter-locked / reference-display / server-owned
};

export type NewRowSources = {
  lastRow: Record<string, string>;
  sticky: Record<string, string>;
  today: string; // already formatted the way the field displays dates
};

export type ResolvedNewRowValues = Array<string | null>; // null = leave as-is

export function resolveNewRowValues(
  fields: NewRowField[],
  rules: Record<string, FieldBehaviour>,
  sources: NewRowSources,
): ResolvedNewRowValues {
  return fields.map((field) => resolveField(field, rules, sources));
}

function resolveField(
  field: NewRowField,
  rules: Record<string, FieldBehaviour>,
  sources: NewRowSources,
): string | null {
  if (!field.writable) return null;
  const rule = rules[field.dataKey];
  if (!rule) return null;
  if (rule === "clear") {
    return field.current !== "" ? "" : null;
  }
  if (rule === "unset") return null;
  // field already holds something → keep it (filter-locked / ledger default outranks rule)
  if (field.current !== "") return null;

  let value: string | undefined;
  switch (rule) {
    case "copy":
      value = sources.lastRow[field.dataKey];
      break;
    case "sticky":
      value = sources.sticky[field.dataKey];
      break;
    case "+1": {
      const base = sources.lastRow[field.dataKey];
      value = base !== undefined ? incrementTrailingNumber(base) ?? undefined : undefined;
      break;
    }
    case "today":
      value = sources.today;
      break;
    default:
      return null;
  }
  if (value === undefined || value === "") return null;
  return value;
}

/** Raise trailing run of ASCII digits by one, keeping width: INV-009 → INV-010. */
export function incrementTrailingNumber(value: string): string | null {
  let digitsStart = -1;
  for (let i = value.length - 1; i >= 0; i--) {
    const ch = value[i];
    if (ch >= "0" && ch <= "9") {
      digitsStart = i;
    } else {
      break;
    }
  }
  if (digitsStart === -1) return null;
  const prefix = value.slice(0, digitsStart);
  const digits = value.slice(digitsStart);
  const width = digits.length;
  let n: bigint;
  try {
    n = BigInt(digits) + 1n;
  } catch {
    return null;
  }
  const next = n.toString().padStart(width, "0");
  // BigInt strips leading zeros then padStart restores width; overflow like 99→100 naturally grows.
  // Keep original width only when not overflowing; padStart already handles overflow correctly.
  return tr("ui-prefix-next", { prefix: prefix, next: next });
}

// ── helpers matching state.rs carry helpers ───────────────────────────────

/** Fields a new row's rules may write — mirrors `FormState::is_carry_writable`. */
export function isCarryWritable(args: {
  isComputed: boolean;
  isFilterLocked: boolean;
  isReferenceDisplay: boolean;
  isChildReference: boolean;
  isServerOwned: boolean;
}): boolean {
  return !args.isComputed && !args.isFilterLocked && !args.isReferenceDisplay && !args.isChildReference && !args.isServerOwned;
}

/** Today in the user's timezone — caller should supply user timezone if available; falls back to local. */
export function todayDateString(timezone?: string): string {
  // Use Intl to get today's date in the requested timezone without extra deps.
  // Format: YYYY-MM-DD which is what `civil::Date::to_string` produces.
  try {
    const now = new Date();
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone || undefined,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const parts = fmt.formatToParts(now);
    const part = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")}`; // en-CA → YYYY-MM-DD
  } catch {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return tr("ui-value1-value2-value3-2", { value1: d.getFullYear(), value2: pad(d.getMonth() + 1), value3: pad(d.getDate()) });
  }
}

export function todayForField(args: {
  fieldType: string; // e.g. "date", "instant", "time", "text"
  todayDate: string; // YYYY-MM-DD
  todayDateTime: string; // YYYY-MM-DDTHH:mm:ss (midnight)
}): string {
  const t = (args.fieldType || "").toLowerCase();
  if (t.includes("time") && !t.includes("date") && !t.includes("instant")) return ""; // time-only → nothing
  if (t === "date" || t.includes("date") && !t.includes("instant") && !t.includes("datetime")) return args.todayDate;
  if (t.includes("instant") || t.includes("datetime") || t.includes("timestamp")) return args.todayDateTime;
  return args.todayDate;
}

export function midnightDateTime(todayDate: string): string {
  return tr("ui-todaydate-t00-00-00", { todayDate: todayDate });
}
