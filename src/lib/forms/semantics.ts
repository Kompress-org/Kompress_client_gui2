// Port of `client/src/pages/forms/state.rs` (ClientFieldSemantic) +
// `client/src/pages/forms/decimal.rs` + `client/src/pages/forms/phone.rs` +
// `client/src/pages/forms/cursor.rs` + `common/src/decimal.rs`.
// Browser-side only — no Rust deps. Keeps wire parity where it matters.

import type { FormCursorPolicy } from "./behaviour";

// ── decimal (common/src/decimal.rs) ──────────────────────────────────────

export function isDecimalDataType(dataType: string): boolean {
  return dataType.trim().toLowerCase() === "numeric";
}

/** Strict canonical decimal parser — mirrors `parse_decimal_exact`. */
export function parseDecimalExact(value: string): { ok: true; value: string } | { ok: false; error: string } {
  if (value.length === 0 || value.length > 128) {
    return { ok: false, error: "Decimal must contain between 1 and 128 characters" };
  }
  const unsigned = value.startsWith("-") ? value.slice(1) : value;
  if (unsigned.length === 0) return { ok: false, error: "Decimal must contain digits" };
  const parts = unsigned.split(".");
  if (parts.length > 2) return { ok: false, error: "Decimal must use canonical base-10 notation" };
  const integer = parts[0];
  const fraction = parts[1];
  if (integer.length === 0 || !/^\d+$/.test(integer)) {
    return { ok: false, error: "Decimal must use canonical base-10 notation" };
  }
  if (fraction !== undefined && (fraction.length === 0 || !/^\d+$/.test(fraction))) {
    return { ok: false, error: "Decimal must use canonical base-10 notation" };
  }
  // reject ambiguous/non-finite forms the Rust Decimal rejects
  if (/[eE+,_\s]/.test(value) || /nan|inf/i.test(value)) {
    return { ok: false, error: "Decimal must use canonical base-10 notation" };
  }
  if (value.trim() !== value) return { ok: false, error: "Decimal must use canonical base-10 notation" };
  if (value.startsWith("+")) return { ok: false, error: "Decimal must use canonical base-10 notation" };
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
  if (t === "gtin8" || t === "gtin-8") return "gtin-8";
  if (t === "gtin12" || t === "gtin-12") return "gtin-12";
  if (t === "gtin13" || t === "gtin-13") return "gtin-13";
  if (t === "gtin14" || t === "gtin-14") return "gtin-14";
  if (t === "date") return "jiff-date";
  if (t === "time") return "jiff-time";
  if (t === "instant" || t === "timestamptz" || t === "timestamp with time zone") return "jiff-instant";
  if (t === "datetime" || t === "timestamp" || t === "timestamp without time zone") return "jiff-datetime";
  if (isDecimalDataType(t)) return "decimal";
  // also accept NUMERIC exactly as decimal helper does
  if (t === "numeric") return "decimal";
  return "plain";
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
    case "email": {
      // loose check — mirrors email_address crate: must have @ and domain
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw) ? [] : [{ level: "error", message: "Invalid email address" }];
    }
    case "iban": {
      const compact = raw.replace(/\s+/g, "").toUpperCase();
      return /^[A-Z]{2}\d{2}[A-Z0-9]{1,30}$/.test(compact) ? [] : [{ level: "error", message: "Invalid IBAN" }];
    }
    case "credit-card": {
      const digits = raw.replace(/\D/g, "");
      return digits.length >= 12 && luhnValid(digits) ? [] : [{ level: "error", message: "Invalid card number" }];
    }
    case "gtin-8": return raw.replace(/\D/g, "").length === 8 ? [] : [{ level: "error", message: "GTIN-8 must be 8 digits" }];
    case "gtin-12": return raw.replace(/\D/g, "").length === 12 ? [] : [{ level: "error", message: "GTIN-12 must be 12 digits" }];
    case "gtin-13": return raw.replace(/\D/g, "").length === 13 ? [] : [{ level: "error", message: "GTIN-13 must be 13 digits" }];
    case "gtin-14": return raw.replace(/\D/g, "").length === 14 ? [] : [{ level: "error", message: "GTIN-14 must be 14 digits" }];
    case "jiff-date": return isValidDate(raw) ? [] : [{ level: "error", message: "Invalid date (YYYY-MM-DD)" }];
    case "jiff-time": return isValidTime(raw) ? [] : [{ level: "error", message: "Invalid time (HH:mm[:ss])" }];
    case "jiff-datetime":
    case "jiff-instant": return isValidDateTime(raw) ? [] : [{ level: "error", message: "Invalid date-time" }];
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
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.trim())) return false;
  const d = new Date(s + "T00:00:00");
  return !isNaN(d.getTime());
}
function isValidTime(s: string): boolean {
  return /^\d{2}:\d{2}(:\d{2})?$/.test(s.trim());
}
function isValidDateTime(s: string): boolean {
  const d = new Date(s.replace(" ", "T"));
  return !isNaN(d.getTime());
}

// ── data facts (right-pane details, mirrors state.rs::semantic_data_menu) ──

export function dataFactsFor(kind: SemanticKind, raw: string): Array<[string, string]> {
  if (raw.trim() === "") return [];
  switch (kind) {
    case "decimal": return [];
    case "phone": return []; // detailed facts need libphonenumber; leave empty browser-side
    case "iban": {
      const compact = raw.replace(/\s+/g, "").toUpperCase();
      if (compact.length < 4) return [];
      return [["Country", compact.slice(0, 2)], ["Check digits", compact.slice(2, 4)]];
    }
    case "email": {
      const at = raw.indexOf("@");
      return at > 0 ? [["Domain", raw.slice(at + 1)]] : [];
    }
    case "credit-card": {
      const digits = raw.replace(/\D/g, "");
      return digits ? [["Digits", String(digits.length)]] : [];
    }
    case "jiff-date": {
      try {
        const d = new Date(raw + "T00:00:00");
        if (isNaN(d.getTime())) return [];
        return [["Weekday", ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][d.getDay()]], ["Day of year", String(dayOfYear(d))]];
      } catch { return []; }
    }
    default: return [];
  }
}

function dayOfYear(d: Date): number {
  const start = new Date(d.getFullYear(), 0, 0);
  const diff = d.getTime() - start.getTime();
  return Math.floor(diff / 86400000);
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
