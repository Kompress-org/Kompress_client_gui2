// Converts raw QR code strings into typed, structured fields.
// Supports Pay by Square (SK), SPAYD / QR Platba (CZ), EPC / SEPA QR (EU),
// Slovak eKasa receipts, JSON objects, key=value/URL parameters, and plain text.

import { parsePayBySquareTsv } from "./payBySquare.ts";

export type QrPayloadFormat =
  | "pay_by_square"
  | "spayd"
  | "epc_qr"
  | "ekasa"
  | "json"
  | "key_value"
  | "text";

export type QrFieldKind = "text" | "money" | "currency" | "date" | "iban" | "number";

export type ParsedQrField = {
  key: string;
  value: string;
  kind: QrFieldKind;
};

export type ParsedQrData = {
  format: QrPayloadFormat;
  raw: string;
  entries: ParsedQrField[];
  fields: Record<string, string>;
};

const KNOWN_FIELD_KINDS: Record<string, QrFieldKind> = {
  amount: "money",
  tax_base: "money",
  vat_amount: "money",
  currency: "currency",
  due_date: "date",
  issue_date: "date",
  tax_date: "date",
  iban: "iban",
};

function inferFieldKind(key: string, value: string): QrFieldKind {
  const lower = key.toLowerCase();
  if (KNOWN_FIELD_KINDS[lower]) return KNOWN_FIELD_KINDS[lower];
  if (lower.includes("iban")) return "iban";
  if (lower.includes("currency") || lower === "cc") return "currency";
  if (lower.endsWith("_date") || lower === "date") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return "date";
  }
  if (lower.includes("amount") || lower.includes("total") || lower.includes("price")) {
    if (/^-?\d+(?:\.\d+)?$/.test(value)) return "money";
  }
  return "text";
}

function normalizeCompactDate(value: string): string | null {
  const clean = value.trim();
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(clean);
  if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  return null;
}

function normalizeDecimal(value: string): string {
  return value.trim().replace(/\s+/g, "").replace(",", ".");
}

function buildResult(format: QrPayloadFormat, raw: string, pairs: Array<[string, string | undefined, QrFieldKind?]>): ParsedQrData {
  const entries: ParsedQrField[] = [];
  const fields: Record<string, string> = {};
  const seen = new Set<string>();

  const add = (key: string, value: string | undefined, kind?: QrFieldKind) => {
    const trimmed = value?.trim();
    if (!trimmed || seen.has(key)) return;
    seen.add(key);
    entries.push({ key, value: trimmed, kind: kind ?? inferFieldKind(key, trimmed) });
    fields[key] = trimmed;
  };

  for (const [key, value, kind] of pairs) add(key, value, kind);
  add("raw_payload", raw, "text");

  return { format, raw, entries, fields };
}

function parseSpayd(raw: string): ParsedQrData | null {
  const trimmed = raw.trim();
  if (!/^SPD\*1\.\d+\*/i.test(trimmed)) return null;

  const parts = trimmed.split("*").slice(2);
  const map = new Map<string, string>();
  for (const part of parts) {
    const colon = part.indexOf(":");
    if (colon <= 0) continue;
    const k = part.slice(0, colon).trim().toUpperCase();
    const rawVal = part.slice(colon + 1);
    let decoded = rawVal;
    try {
      decoded = decodeURIComponent(rawVal);
    } catch {
      decoded = rawVal;
    }
    if (decoded.trim()) map.set(k, decoded.trim());
  }

  const acc = map.get("ACC") ?? "";
  const [ibanRaw, bicRaw] = acc.split("+");
  const iban = ibanRaw ? ibanRaw.replace(/\s+/g, "").toUpperCase() : undefined;
  const bic = bicRaw ? bicRaw.replace(/\s+/g, "").toUpperCase() : undefined;

  const pairs: Array<[string, string | undefined, QrFieldKind?]> = [
    ["iban", iban, "iban"],
    ["bic", bic, "text"],
    ["amount", map.has("AM") ? normalizeDecimal(map.get("AM")!) : undefined, "money"],
    ["currency", map.get("CC")?.toUpperCase(), "currency"],
    ["due_date", map.has("DT") ? (normalizeCompactDate(map.get("DT")!) ?? map.get("DT")) : undefined, "date"],
    ["variable_symbol", map.get("X-VS"), "text"],
    ["constant_symbol", map.get("X-KS"), "text"],
    ["specific_symbol", map.get("X-SS"), "text"],
    ["reference", map.get("RF"), "text"],
    ["beneficiary_name", map.get("RN"), "text"],
    ["note", map.get("MSG"), "text"],
  ];

  // Czech QR Faktura (X-INV) embedded sub-fields separated by '%2A' (decoded as '*')
  const invRaw = map.get("X-INV");
  if (invRaw) {
    for (const sub of invRaw.split("*")) {
      const idx = sub.indexOf(":");
      if (idx <= 0) continue;
      const sk = sub.slice(0, idx).trim().toUpperCase();
      const sv = sub.slice(idx + 1).trim();
      if (!sv) continue;
      if (sk === "ID") pairs.push(["invoice_id", sv, "text"]);
      else if (sk === "DD") pairs.push(["issue_date", normalizeCompactDate(sv) ?? sv, "date"]);
      else if (sk === "TD") pairs.push(["tax_date", normalizeCompactDate(sv) ?? sv, "date"]);
      else if (sk === "INI") pairs.push(["supplier_ico", sv, "text"]);
      else if (sk === "VI") pairs.push(["supplier_vat_id", sv, "text"]);
      else if (sk === "IN2") pairs.push(["customer_ico", sv, "text"]);
      else if (sk === "VI2") pairs.push(["customer_vat_id", sv, "text"]);
      else if (sk === "MSG") pairs.push(["note", sv, "text"]);
    }
  }

  return buildResult("spayd", raw, pairs);
}

function parseEpcQr(raw: string): ParsedQrData | null {
  const lines = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  if (lines.length < 7) return null;
  if (lines[0].trim() !== "BCD") return null;
  if (!/^00[12]$/.test(lines[1].trim())) return null;
  if (lines[3].trim() !== "SCT") return null;

  const bic = lines[4]?.trim().toUpperCase();
  const beneficiary = lines[5]?.trim();
  const iban = lines[6]?.replace(/\s+/g, "").toUpperCase();
  const amountLine = lines[7]?.trim() ?? "";
  let currency: string | undefined;
  let amount: string | undefined;
  const amountMatch = /^([A-Z]{3})\s*([0-9]+(?:[.,][0-9]+)?)$/i.exec(amountLine);
  if (amountMatch) {
    currency = amountMatch[1].toUpperCase();
    amount = normalizeDecimal(amountMatch[2]);
  }
  const purpose = lines[8]?.trim();
  const reference = lines[9]?.trim();
  const note = lines[10]?.trim();

  return buildResult("epc_qr", raw, [
    ["beneficiary_name", beneficiary, "text"],
    ["iban", iban, "iban"],
    ["bic", bic, "text"],
    ["amount", amount, "money"],
    ["currency", currency, "currency"],
    ["reference", reference, "text"],
    ["purpose", purpose, "text"],
    ["note", note, "text"],
  ]);
}

function parseEkasa(raw: string): ParsedQrData | null {
  const trimmed = raw.trim();
  // Slovak eKasa QR codes carry either a direct receipt ID (`O-...`) or the FS SR verify URL.
  if (/^O-[A-F0-9]{32}$/i.test(trimmed)) {
    return buildResult("ekasa", raw, [["receipt_id", trimmed.toUpperCase(), "text"]]);
  }
  if (/^https?:\/\/(?:www\.)?ekasa\.financnasprava\.sk\b/i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const id = url.searchParams.get("id") ?? url.searchParams.get("uid") ?? undefined;
      return buildResult("ekasa", raw, [["receipt_id", id, "text"]]);
    } catch {
      return buildResult("ekasa", raw, []);
    }
  }
  return null;
}

function parseJsonObject(raw: string): ParsedQrData | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const pairs: Array<[string, string | undefined, QrFieldKind?]> = [];
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value === null || value === undefined) continue;
      if (typeof value === "string") {
        pairs.push([key, value]);
      } else if (typeof value === "number" || typeof value === "boolean") {
        pairs.push([key, String(value)]);
      } else {
        pairs.push([key, JSON.stringify(value), "text"]);
      }
    }
    if (pairs.length === 0) return null;
    return buildResult("json", raw, pairs);
  } catch {
    return null;
  }
}

function parseKeyValue(raw: string): ParsedQrData | null {
  const trimmed = raw.trim();
  // URL with query parameters (at least 2 params)
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const params = [...url.searchParams.entries()].filter(([k, v]) => k.trim() && v.trim());
      if (params.length >= 2) {
        return buildResult("key_value", raw, params.map(([k, v]) => [k.trim(), v.trim()]));
      }
    } catch {
      // Not a valid URL
    }
    return null;
  }

  // Multi-line `key: value` or `key=value`
  const lines = trimmed.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) return null;
  const pairs: Array<[string, string | undefined, QrFieldKind?]> = [];
  for (const line of lines) {
    const match = /^([A-Za-z0-9_.-]{1,40})\s*[:=]\s*(.+)$/.exec(line);
    if (!match) return null;
    pairs.push([match[1].trim(), match[2].trim()]);
  }
  return buildResult("key_value", raw, pairs);
}

/**
 * Parses a scanned QR string into normalized structured data.
 * For Slovak Pay by Square payloads, pass the verified TSV returned by the
 * Rust `decode_pay_by_square` Tauri command.
 */
export function parseQrPayload(raw: string, payBySquareTsv?: string | null): ParsedQrData {
  const trimmed = raw.trim();

  const spayd = parseSpayd(trimmed);
  if (spayd) return spayd;

  const epc = parseEpcQr(trimmed);
  if (epc) return epc;

  const ekasa = parseEkasa(trimmed);
  if (ekasa) return ekasa;

  const json = parseJsonObject(trimmed);
  if (json) return json;

  if (payBySquareTsv) {
    const pbs = parsePayBySquareTsv(payBySquareTsv);
    if (pbs) {
      return buildResult("pay_by_square", raw, [
        ["invoice_id", pbs.invoice_id, "text"],
        ["amount", pbs.amount, "money"],
        ["currency", pbs.currency, "currency"],
        ["due_date", pbs.due_date, "date"],
        ["variable_symbol", pbs.variable_symbol, "text"],
        ["constant_symbol", pbs.constant_symbol, "text"],
        ["specific_symbol", pbs.specific_symbol, "text"],
        ["reference", pbs.reference, "text"],
        ["iban", pbs.iban, "iban"],
        ["bic", pbs.bic, "text"],
        ["beneficiary_name", pbs.beneficiary_name, "text"],
        ["beneficiary_address", pbs.beneficiary_address, "text"],
        ["note", pbs.note, "text"],
      ]);
    }
  }

  const kv = parseKeyValue(trimmed);
  if (kv) return kv;

  return buildResult("text", raw, []);
}
