import { isCanonicalDate } from "../../shared/temporal/temporal.ts";
import { calendarDate, calendarDayOfYear } from "../../shared/temporal/temporalCalendar.ts";
import { getLanguage, translate as tr } from "@/i18n";
// Port of `client/src/pages/forms/state.rs` (ClientFieldSemantic) +
// `client/src/pages/forms/decimal.rs` + `client/src/pages/forms/phone.rs` +
// `client/src/pages/forms/cursor.rs` + `common/src/decimal.rs`.
// Browser-side only — no Rust deps. Keeps wire parity where it matters.

import type { FormCursorPolicy } from "./behaviour.ts";
import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/max";

// ── decimal (common/src/decimal.rs) ──────────────────────────────────────

export function isDecimalDataType(dataType: string): boolean {
  return dataType.trim().toLowerCase() === "numeric";
}

/** Strict canonical decimal parser — mirrors `parse_decimal_exact`. */
export function parseDecimalExact(value: string): { ok: true; value: string } | { ok: false; error: string } {
  if (value.length === 0 || value.length > 128) {
    return { ok: false, error: tr("ui-decimal-must-contain-between-1-and-128-characters") };
  }
  const unsigned = value.startsWith("-") ? value.slice(1) : value;
  if (unsigned.length === 0) return { ok: false, error: tr("ui-decimal-must-contain-digits") };
  const parts = unsigned.split(".");
  if (parts.length > 2) return { ok: false, error: tr("ui-decimal-must-use-canonical-base-10-notation") };
  const integer = parts[0];
  const fraction = parts[1];
  if (integer.length === 0 || !/^\d+$/.test(integer)) {
    return { ok: false, error: tr("ui-decimal-must-use-canonical-base-10-notation") };
  }
  if (fraction !== undefined && (fraction.length === 0 || !/^\d+$/.test(fraction))) {
    return { ok: false, error: tr("ui-decimal-must-use-canonical-base-10-notation") };
  }
  // reject ambiguous/non-finite forms the Rust Decimal rejects
  if (/[eE+,_\s]/.test(value) || /nan|inf/i.test(value)) {
    return { ok: false, error: tr("ui-decimal-must-use-canonical-base-10-notation") };
  }
  if (value.trim() !== value) return { ok: false, error: tr("ui-decimal-must-use-canonical-base-10-notation") };
  if (value.startsWith("+")) return { ok: false, error: tr("ui-decimal-must-use-canonical-base-10-notation") };
  if (value.includes("..") || integer.startsWith("00") && false) { /* allow leading zeros — Rust Decimal does */ }
  // Rust Decimal range check: approx ±79e28. Use BigInt scale check as proxy.
  // Just ensure no more than 28 significant digits? Keep lenient and let server be final arbiter.
  return { ok: true, value };
}

export function decimalCanonicalValue(raw: string): { ok: true; value: string } | { ok: false; error: string } {
  if (raw.trim() === "") return { ok: true, value: "" };
  return parseDecimalExact(raw);
}

// ── logical type → semantic kind ─────────────────────────────────────────

export type SemanticKind =
  | "jiff-date" | "jiff-time" | "jiff-datetime" | "jiff-instant"
  | "phone" | "phone-extension"
  | "iban" | "email" | "credit-card"
  | "gtin-8" | "gtin-12" | "gtin-13" | "gtin-14"
  | "decimal" | "plain";

export function semanticKindFor(dataType: string): SemanticKind {
  const t = dataType.trim().toLowerCase();
  if (t === "phone_extension") return "phone-extension";
  if (t === "phone") return "phone";
  if (t === "iban") return "iban";
  if (t === "email" || t === "email_address") return "email";
  if (t === "credit_card" || t === "credit-card") return "credit-card";
  if (t === "gtin8" || t === "gtin-8" || t === "gtin_8") return "gtin-8";
  if (t === "gtin12" || t === "gtin-12" || t === "gtin_12") return "gtin-12";
  if (t === "gtin13" || t === "gtin-13" || t === "gtin_13") return "gtin-13";
  if (t === "gtin14" || t === "gtin-14" || t === "gtin_14") return "gtin-14";
  if (t === "date") return "jiff-date";
  if (t === "time") return "jiff-time";
  if (t === "instant" || t === "user_datetime" || t === "timestamptz" || t === "timestamp with time zone") return "jiff-instant";
  if (t === "datetime" || t === "raw_datetime" || t === "timestamp" || t === "timestamp without time zone") return "jiff-datetime";
  if (isDecimalDataType(t)) return "decimal";
  // also accept NUMERIC exactly as decimal helper does
  if (t === "numeric") return "decimal";
  return "plain";
}

// ── Rust-checked kinds (answers filled by the server through fieldChecks.ts) ──

export const RUST_CHECKED_KINDS: readonly SemanticKind[] = ["phone", "phone-extension", "iban", "email"];

const RUST_FIELD_TYPES: Partial<Record<SemanticKind, string>> = {
  phone: "phone",
  "phone-extension": "phone_extension",
  iban: "iban",
  email: "email_address",
};

export function rustFieldTypeFor(kind: SemanticKind): string | null {
  return RUST_FIELD_TYPES[kind] ?? null;
}

const rustChecks = new Map<string, string | null>();
let rustCheckCountryValue = "";
let rustChecksVersionValue = 0;
const rustCheckListeners = new Set<() => void>();

const rustCheckKey = (kind: SemanticKind, raw: string) => `${kind}\u0000${raw}`;

// Why Rust left a `[date_words]` today word, or a day and month without a year, in a date field instead of a date.
const dateHints = new Map<string, string>();

export function storeDateHint(raw: string, hint: string) {
  dateHints.set(raw, hint);
  notifyRustChecks();
}

// Why Rust refuses the text of an account number field. Its data type says nothing about that, so it has no semantic kind.
const accountNumberProblems = new Map<string, string>();

export function storeAccountNumberProblem(raw: string, message: string) {
  if (accountNumberProblems.get(raw) === message) return;
  accountNumberProblems.set(raw, message);
  notifyRustChecks();
}

export function accountNumberProblem(raw: string): string | undefined {
  return accountNumberProblems.get(raw);
}

function notifyRustChecks() {
  rustChecksVersionValue += 1;
  for (const listener of rustCheckListeners) listener();
}

/** Phone validity depends on the default country, so a change drops every stored answer. */
export function rustCheckCountry(country: string) {
  if (country === rustCheckCountryValue) return;
  rustChecks.clear();
  rustCheckCountryValue = country;
  notifyRustChecks();
}

export function rustCheckMissing(kind: SemanticKind, raw: string): boolean {
  return !rustChecks.has(rustCheckKey(kind, raw));
}

/** An answer checked for another phone country than the current one is dropped. */
export function storeRustCheck(kind: SemanticKind, raw: string, error: string | null, country: string) {
  if (country !== rustCheckCountryValue) return;
  rustChecks.set(rustCheckKey(kind, raw), error);
  notifyRustChecks();
}

export function subscribeRustChecks(listener: () => void): () => void {
  rustCheckListeners.add(listener);
  return () => {
    rustCheckListeners.delete(listener);
  };
}

export function rustChecksVersion(): number {
  return rustChecksVersionValue;
}

// ── diagnostics (mirrors FieldSemantic::diagnostics) ───────────────────────

export type Diagnostic = { level: "error" | "warning"; message: string };

export function diagnosticsFor(kind: SemanticKind, raw: string): Diagnostic[] {
  if (raw.trim() === "") return [];
  switch (kind) {
    case "decimal": {
      const r = parseDecimalExact(raw);
      return r.ok ? [] : [{ level: "error", message: r.error }];
    }
    case "email":
    case "phone":
    case "phone-extension":
    case "iban": {
      const error = rustChecks.get(rustCheckKey(kind, raw));
      if (!error) return [];
      const message = kind === "email" && error === "invalid email address" ? tr("ui-invalid-email-address") : error;
      return [{ level: "error", message }];
    }
    case "credit-card": {
      const digits = raw.replace(/\D/g, "");
      return digits.length >= 12 && luhnValid(digits) ? [] : [{ level: "error", message: tr("ui-invalid-card-number") }];
    }
    case "gtin-8": return gtinDiagnostics(raw, 8);
    case "gtin-12": return gtinDiagnostics(raw, 12);
    case "gtin-13": return gtinDiagnostics(raw, 13);
    case "gtin-14": return gtinDiagnostics(raw, 14);
    case "jiff-date": {
      const hint = dateHints.get(raw);
      if (hint) return [{ level: "error", message: hint }];
      return isValidDate(raw) ? [] : [{ level: "error", message: tr("reports-invalid-date") }];
    }
    case "jiff-time": return isValidTime(raw) ? [] : [{ level: "error", message: tr("ui-invalid-time-hh-mm-ss") }];
    case "jiff-datetime":
    case "jiff-instant": return isValidDateTime(raw) ? [] : [{ level: "error", message: tr("ui-invalid-date-time") }];
    default: return [];
  }
}

function luhnValid(digits: string): boolean {
  let sum = 0, alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = parseInt(digits[i], 10);
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n; alt = !alt;
  }
  return sum % 10 === 0;
}

function isValidDate(s: string): boolean {
  return isCanonicalDate(s);
}
function isValidTime(s: string): boolean {
  return /^\d{2}:\d{2}(:\d{2})?$/.test(s.trim());
}
function isValidDateTime(s: string): boolean {
  if (!isCanonicalDate(s.slice(0, 10)) || !/[T ]/.test(s[10] ?? "")) return false;
  const d = new Date(s.replace(" ", "T"));
  return !isNaN(d.getTime());
}

// ── data facts (right-pane details, mirrors state.rs::semantic_data_menu) ──

export function dataFactsFor(
  kind: SemanticKind,
  raw: string,
  preferences: { timezone?: string; phoneCountry?: string } = {},
): Array<[string, string]> {
  if (raw.trim() === "") return [];
  switch (kind) {
    case "decimal": return [];
    case "phone": {
      const localeRegion = navigator.language.split("-")[1]?.toUpperCase() as CountryCode | undefined;
      const configuredRegion = preferences.phoneCountry?.trim().toUpperCase() as CountryCode | undefined;
      const phone = parsePhoneNumberFromString(raw, configuredRegion || localeRegion);
      if (!phone) return [];
      return [
        [tr("ui-country"), phone.country ?? tr("common-unknown")],
        [tr("ui-calling-code"), `+${phone.countryCallingCode}`],
        [tr("ui-number-type"), phone.getType() ?? tr("common-unknown")],
      ];
    }
    case "iban": {
      const compact = raw.replace(/\s+/g, "").toUpperCase();
      if (compact.length < 4) return [];
      const rows: Array<[string, string]> = [[tr("ui-country"), compact.slice(0, 2)]];
      const bankRanges: Record<string, [number, number]> = {
        AT: [4, 9], BE: [4, 7], CH: [4, 9], CZ: [4, 8], DE: [4, 12], ES: [4, 8], GB: [4, 8], IE: [4, 8], IT: [5, 10], NL: [4, 8], PL: [4, 12], SK: [4, 8],
      };
      const bankRange = bankRanges[compact.slice(0, 2)];
      if (bankRange && compact.length >= bankRange[1]) rows.push([tr("ui-bank"), compact.slice(...bankRange)]);
      if (compact.startsWith("GB") && compact.length >= 14) rows.push([tr("ui-branch"), compact.slice(8, 14)]);
      return rows;
    }
    case "email": {
      const at = raw.indexOf("@");
      const domain = at > 0 ? raw.slice(at + 1) : "";
      return domain ? [[tr("ui-domain"), domain]] : [];
    }
    case "credit-card": {
      const digits = raw.replace(/\D/g, "");
      const brand = cardBrand(digits);
      return brand ? [[tr("ui-card-type"), brand]] : [];
    }
    case "gtin-8":
    case "gtin-12":
    case "gtin-13":
    case "gtin-14": {
      const digits = raw.replace(/\D/g, "");
      const expectedLength = Number(kind.slice(5));
      const rows: Array<[string, string]> = [[tr("ui-format"), `GTIN-${expectedLength}`]];
      if (digits) rows.push([tr("ui-check-digit"), digits.at(-1) ?? ""]);
      const corrected = repairGtin(digits, expectedLength);
      if (corrected && corrected !== digits) rows.push([tr("ui-corrected-value"), corrected]);
      return rows;
    }
    case "jiff-date":
    case "jiff-datetime":
    case "jiff-instant": {
      try {
        const datePart = raw.trim().slice(0, 10);
        if (!isCanonicalDate(datePart)) return [];
        const rows: Array<[string, string]> = [
          [tr("ui-weekday"), new Intl.DateTimeFormat(getLanguage(), { weekday: "long", timeZone: "UTC" }).format(calendarDate(datePart))],
          [tr("ui-day-of-year"), String(calendarDayOfYear(datePart))],
        ];
        if (kind === "jiff-instant") rows.unshift([tr("field-timezone"), preferences.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || tr("ui-unavailable")]);
        return rows;
      } catch { return []; }
    }
    default: return [];
  }
}

function cardBrand(digits: string): string | null {
  if (/^4/.test(digits)) return tr("ui-visa");
  if (/^(5[1-5]|2(?:2[2-9]|[3-6]\d|7[01]|720))/.test(digits)) return tr("ui-mastercard");
  if (/^3[47]/.test(digits)) return tr("ui-american-express");
  if (/^(6011|65|64[4-9])/.test(digits)) return tr("ui-discover");
  if (/^35/.test(digits)) return tr("ui-jcb");
  if (/^3(?:0[0-5]|[68])/.test(digits)) return tr("ui-diners-club");
  if (/^(50|5[6-9]|6)/.test(digits)) return tr("ui-maestro");
  return null;
}

function repairGtin(digits: string, expectedLength: number): string | null {
  if (!/^\d+$/.test(digits) || digits.length !== expectedLength) return null;
  const body = digits.slice(0, -1);
  const sum = [...body].reverse().reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 3 : 1), 0);
  return tr("ui-body-value2", { body: body, value2: (10 - (sum % 10)) % 10 });
}

function gtinDiagnostics(raw: string, expectedLength: number): Diagnostic[] {
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== expectedLength) return [{ level: "error", message: tr("ui-gtin-expectedlength-must-be-expectedlength-2-digits", { expectedLength: expectedLength, expectedLength_2: expectedLength }) }];
  return repairGtin(digits, expectedLength) === digits ? [] : [{ level: "error", message: tr("ui-invalid-gtin-expectedlength-check-digit", { expectedLength: expectedLength }) }];
}

// ── cursor resolver (client/src/pages/forms/cursor.rs) ────────────────────

export function resolveTargetField(args: {
  fields: Array<{ dataKey: string; isComputed?: boolean }>;
  navigableIndices: number[]; // indices that can receive focus
  currentField: number;
  policy: FormCursorPolicy;
  isFilterLocked: (idx: number) => boolean;
}): number | null {
  const editable = args.navigableIndices.filter((i) => !args.isFilterLocked(i));
  const fallback = editable[0] ?? args.navigableIndices[0] ?? null;
  const row = args.policy.row;
  if (row.kind === "keyword") {
    switch (row.keyword) {
      case "preserve": return editable.includes(args.currentField) ? args.currentField : fallback;
      case "start": return fallback;
      case "end": return editable[editable.length - 1] ?? fallback;
    }
  }
  // field target
  const idx = args.fields.findIndex((f) => f.dataKey === row.field);
  if (idx >= 0 && editable.includes(idx)) return idx;
  return fallback;
}
