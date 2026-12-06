import { translate as tr } from "@/i18n";
import { calendarToday } from "../../shared/temporal/temporalCalendar.ts";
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
  try {
    return calendarToday(timezone);
  } catch {
    // An unknown time zone falls back to the device's.
    return calendarToday();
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
