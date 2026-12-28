// Maps parsed QR fields to a target table's writable columns and builds the
// record payload for `recordsApi.createRecord`.

import type { ValueWrite } from "../../records/lib/computedScripts.ts";
import type { ColumnInfo } from "../../tables/api.ts";
import type { ParsedQrData, ParsedQrField } from "./qrPayloadParser.ts";

export type QrColumnMapping = Record<string, string>; // qrFieldKey -> table column name ("" = unmapped)

const STORAGE_PREFIX = "kompress:qr-mapping:v1:";

/** Returns columns that a client can write into when inserting a new row. */
export function writableQrColumns(columns: readonly ColumnInfo[]): ColumnInfo[] {
  return columns.filter((col) => (
    (col.editability === "editable" || col.editability === "auto_editable")
    && !col.link_target
    && !col.quantity_ledger
    && col.boolean_ledger === null
    && col.origin !== "child_reference"
    && col.origin !== "linked_value"
    && col.origin !== "read_only"
  ));
}

function normalizeName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Multilingual name hints (EN / SK / CZ / HU) for automatic QR-field-to-column matching. */
const FIELD_NAME_HINTS: Record<string, readonly string[]> = {
  invoice_id: ["invoice_id", "invoice_number", "invoice", "cislo_faktury", "faktura", "doklad", "document", "szamlaszam", "bizonylat"],
  amount: ["amount", "total", "suma", "ciastka", "castka", "celkom", "celkem", "osszeg", "cena", "price", "value"],
  currency: ["currency", "mena", "penznem", "deviza"],
  due_date: ["due_date", "splatnost", "datum_splatnosti", "esedekesseg", "payment_date", "date", "datum"],
  issue_date: ["issue_date", "datum_vystavenia", "datum_vystaveni", "kiallitas", "issued"],
  tax_date: ["tax_date", "datum_dodania", "duzp", "teljesites"],
  variable_symbol: ["variable_symbol", "variabilny_symbol", "variabilni_symbol", "vs", "var_symbol"],
  constant_symbol: ["constant_symbol", "konstantny_symbol", "konstantni_symbol", "ks", "konst_symbol"],
  specific_symbol: ["specific_symbol", "specificky_symbol", "ss", "spec_symbol"],
  reference: ["reference", "referencia", "referencne", "hivatkozas", "ref"],
  iban: ["iban", "bank_account", "ucet", "cislo_uctu", "bankszamla"],
  bic: ["bic", "swift"],
  beneficiary_name: ["beneficiary_name", "beneficiary", "supplier", "dodavatel", "vendor", "partner", "company", "firma", "name", "nazov", "nazev", "szallito", "nev"],
  beneficiary_address: ["beneficiary_address", "address", "adresa", "cim"],
  supplier_ico: ["supplier_ico", "ico", "ic", "registration_number", "cegjegyzekszam"],
  supplier_vat_id: ["supplier_vat_id", "ic_dph", "dic", "vat_id", "vat", "adoszam"],
  receipt_id: ["receipt_id", "ekasa_id", "ekasa", "doklad", "uid"],
  note: ["note", "poznamka", "description", "popis", "sprava", "zprava", "megjegyzes", "memo", "message"],
  purpose: ["purpose", "ucel", "cel"],
  raw_payload: ["raw_payload", "qr_payload", "qr_code", "qr_data", "qr", "payload", "raw"],
};

function matchesType(field: ParsedQrField, column: ColumnInfo): boolean {
  const declared = column.declared_type.toLowerCase();
  switch (field.kind) {
    case "iban":
      return declared === "iban";
    case "money":
      return declared === "money" || declared.startsWith("money(") || declared === "numeric" || declared.startsWith("numeric(") || declared === "decimal";
    case "currency":
      return declared === "currency" || declared === "iso_currency";
    case "date":
      return declared === "date" || declared.startsWith("timestamp") || declared.startsWith("instant");
    default:
      return false;
  }
}

function columnScore(field: ParsedQrField, column: ColumnInfo): number {
  const colNorm = normalizeName(column.name);
  const keyNorm = normalizeName(field.key);
  const hints = FIELD_NAME_HINTS[field.key] ?? [keyNorm];

  let score = 0;
  if (colNorm === keyNorm) score += 100;
  else if (hints.includes(colNorm)) score += 90;
  else if (hints.some((hint) => hint.length >= 3 && (colNorm.includes(hint) || hint.includes(colNorm)))) score += 50;

  if (matchesType(field, column)) score += 40;

  // Avoid mapping non-date fields to date columns or non-iban fields to iban columns.
  const declared = column.declared_type.toLowerCase();
  if (declared === "iban" && field.kind !== "iban") return 0;
  if ((declared === "date" || declared.startsWith("timestamp") || declared.startsWith("instant")) && field.kind !== "date") return 0;
  if ((declared === "money" || declared.startsWith("money(")) && field.kind !== "money" && field.kind !== "number") return 0;

  return score;
}

/**
 * Produces an initial mapping from parsed QR fields to writable table columns.
 * Priority: server-configured admin mappings -> local saved user choices ->
 * multilingual name/type auto-matching.
 */
export function suggestQrColumnMappings(
  parsed: ParsedQrData,
  columns: readonly ColumnInfo[],
  saved?: QrColumnMapping | null,
  serverDefaults?: QrColumnMapping | null,
): QrColumnMapping {
  const writable = writableQrColumns(columns);
  const writableNames = new Set(writable.map((col) => col.name));
  const usedColumns = new Set<string>();
  const mapping: QrColumnMapping = {};

  // 1. Apply valid server-configured defaults first.
  if (serverDefaults) {
    for (const entry of parsed.entries) {
      const target = serverDefaults[entry.key];
      if (target && writableNames.has(target) && !usedColumns.has(target)) {
        mapping[entry.key] = target;
        usedColumns.add(target);
      }
    }
  }

  // 2. Apply valid saved local choices for remaining fields.
  if (saved) {
    for (const entry of parsed.entries) {
      if (mapping[entry.key]) continue;
      const target = saved[entry.key];
      if (target && writableNames.has(target) && !usedColumns.has(target)) {
        mapping[entry.key] = target;
        usedColumns.add(target);
      }
    }
  }

  // 2. Greedy best-score auto-mapping for unmapped fields.
  const candidates: Array<{ key: string; column: string; score: number }> = [];
  for (const entry of parsed.entries) {
    if (mapping[entry.key]) continue;
    for (const col of writable) {
      if (usedColumns.has(col.name)) continue;
      const score = columnScore(entry, col);
      if (score >= 40) candidates.push({ key: entry.key, column: col.name, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  for (const candidate of candidates) {
    if (mapping[candidate.key] || usedColumns.has(candidate.column)) continue;
    mapping[candidate.key] = candidate.column;
    usedColumns.add(candidate.column);
  }

  // 3. Fallback for plain-text QR codes: if nothing matched, map raw_payload to the first text column.
  if (Object.keys(mapping).length === 0) {
    const firstText = writable.find((col) => {
      const t = col.declared_type.toLowerCase();
      return t === "text" || t === "string" || t.startsWith("varchar");
    });
    if (firstText && parsed.fields.raw_payload) {
      mapping.raw_payload = firstText.name;
    }
  }

  return mapping;
}

/** A scan supplies explicit inputs for mapped fields. Leave unmapped fields to the server. */
export function qrRecordWrites(values: Record<string, string>, writable: readonly ColumnInfo[]) {
  return Object.fromEntries(writable.flatMap((column) => {
    if (!Object.hasOwn(values, column.name)) return [];
    const value = values[column.name];
    return [[column.name, column.editability === "auto_editable" ? { mode: "manual", value } satisfies ValueWrite : value]];
  }));
}

/** Mapped nonempty values for either the editable form or a direct QR insert. */
export function buildRecordPayload(
  entries: readonly ParsedQrField[],
  mapping: QrColumnMapping,
  overrides: Readonly<Record<string, string>>,
): Record<string, string> {
  const payload: Record<string, string> = {};
  for (const entry of entries) {
    const column = mapping[entry.key];
    if (!column) continue;
    const raw = (overrides[entry.key] ?? entry.value).trim();
    if (!raw) continue;
    payload[column] = raw;
  }
  return payload;
}

export function loadSavedQrMapping(profile: string, table: string): QrColumnMapping | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${profile}/${table}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const result: QrColumnMapping = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "string") result[k] = v;
    }
    return result;
  } catch {
    return null;
  }
}

export function saveQrMapping(profile: string, table: string, mapping: QrColumnMapping): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${profile}/${table}`, JSON.stringify(mapping));
  } catch {
    // Ignore storage quota / private mode errors.
  }
}

export function editedQrValues(parsed: ParsedQrData | null, overrides: Record<string, string>, submitted?: Record<string, string> | null) {
  return !!parsed?.entries.some(({ key, value }) => (overrides[key] ?? value) !== (submitted?.[key] ?? value));
}

export function qrSubmissionIssues(parsed: ParsedQrData | null, mapping: QrColumnMapping, payload: Record<string, string>,
  writable: readonly ColumnInfo[], current: Record<string, string> = {}) {
  const filled = (name: string) => Object.hasOwn(current, name) && current[name]?.trim();
  const missing = writable.filter(col => col.validation?.required && !Object.hasOwn(payload, col.name) && !filled(col.name)).map(col => col.name);
  // raw_payload duplicates the entire scan and is always added by the parser.
  const ignored = parsed?.entries.filter(({ key }) => key !== "raw_payload" && (!mapping[key] || !Object.hasOwn(payload, mapping[key]))).map(({ key }) => key) ?? [];
  const overwritten = Object.keys(payload).filter(name => filled(name) && current[name] !== payload[name]);
  return { missing, ignored, overwritten };
}
