import type { TableQrInputConfig as SavedConfig } from "../../shared/api/generated/types/common/qr_input_config.ts";
// Typed client helpers for server-advertised per-table QR input configuration.
// The server only stores whether a table allows QR scanning plus optional
// field->column mappings; all scanning and QR decoding stays client-side.

import type { WorkspaceTable } from "../../workspace/workspaceCache.ts";

export const QR_FIELD_KEYS = [
  "invoice_id",
  "amount",
  "currency",
  "due_date",
  "issue_date",
  "tax_date",
  "variable_symbol",
  "constant_symbol",
  "specific_symbol",
  "reference",
  "iban",
  "bic",
  "beneficiary_name",
  "beneficiary_address",
  "supplier_ico",
  "supplier_vat_id",
  "receipt_id",
  "note",
  "purpose",
  "raw_payload",
] as const;

export type QrFieldKey = (typeof QR_FIELD_KEYS)[number];

/** Matches `kompress.table_definition.QrFieldKind` proto numbers (1..20). */
const PROTO_NUMBER_TO_QR_FIELD: Record<number, QrFieldKey> = {
  1: "invoice_id",
  2: "amount",
  3: "currency",
  4: "due_date",
  5: "issue_date",
  6: "tax_date",
  7: "variable_symbol",
  8: "constant_symbol",
  9: "specific_symbol",
  10: "reference",
  11: "iban",
  12: "bic",
  13: "beneficiary_name",
  14: "beneficiary_address",
  15: "supplier_ico",
  16: "supplier_vat_id",
  17: "receipt_id",
  18: "note",
  19: "purpose",
  20: "raw_payload",
};

const QR_FIELD_SET = new Set<string>(QR_FIELD_KEYS);

export type TableQrFieldMapping = {
  qr_field: QrFieldKey;
  column_name: string;
};

export type TableQrInputConfig = {
  enabled: boolean;
  field_mappings: TableQrFieldMapping[];
};

/** The settings as the table command answers them. Rust leaves the list out while nothing is mapped. */
export function savedQrInputConfig({ enabled, field_mappings = [] }: SavedConfig): TableQrInputConfig {
  return { enabled, field_mappings: field_mappings.map(({ qr_field, column_name }) => ({ qr_field, column_name })) };
}

export function normalizeQrFieldKey(raw: unknown): QrFieldKey | null {
  if (typeof raw === "number") {
    return PROTO_NUMBER_TO_QR_FIELD[raw] ?? null;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (QR_FIELD_SET.has(trimmed)) return trimmed as QrFieldKey;
    const stripped = trimmed.toLowerCase().replace(/^qr_field_kind_/, "");
    if (QR_FIELD_SET.has(stripped)) return stripped as QrFieldKey;
  }
  return null;
}

export function parseTableQrInputConfig(table: WorkspaceTable | null | undefined): TableQrInputConfig {
  const raw = table?.qr_input_config ?? table?.qrInputConfig;
  if (!raw || typeof raw !== "object") {
    return { enabled: false, field_mappings: [] };
  }
  const enabled = Boolean(raw.enabled);
  const rawList = Array.isArray(raw.field_mappings)
    ? raw.field_mappings
    : Array.isArray((raw as { fieldMappings?: unknown[] }).fieldMappings)
      ? (raw as { fieldMappings: unknown[] }).fieldMappings
      : [];
  const field_mappings: TableQrFieldMapping[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const qr_field = normalizeQrFieldKey(rec.qr_field ?? rec.qrField);
    const column_name = String(rec.column_name ?? rec.columnName ?? "").trim();
    if (qr_field && column_name) {
      field_mappings.push({ qr_field, column_name });
    }
  }
  return { enabled, field_mappings };
}

export function isTableQrEnabled(table: WorkspaceTable | null | undefined): boolean {
  return parseTableQrInputConfig(table).enabled;
}

export function serverQrMappingRecord(config: TableQrInputConfig | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!config) return out;
  for (const mapping of config.field_mappings) {
    if (mapping.qr_field && mapping.column_name) {
      out[mapping.qr_field] = mapping.column_name;
    }
  }
  return out;
}

/** Resolves the catalog profile to query on `/qr-scan` from URL query + workspace state. */
export function resolveQrScanProfile(requestedProfile: string, selectedProfile: string): string {
  // An address never leads out of the selected profile. Without one only shared tables are left.
  const selected = selectedProfile.trim();
  return selected || (requestedProfile.trim() === "global" ? "global" : "");
}

/**
 * Picks the target table on `/qr-scan` without snapping back to a URL query
 * parameter once the user has switched to another table.
 */
export function selectQrTargetTable(
  insertableTables: readonly string[],
  current: string,
  pendingRequestedTable: string | null,
  selectedTable: string,
): string {
  if (insertableTables.length === 0) return "";
  if (pendingRequestedTable && insertableTables.includes(pendingRequestedTable)) return pendingRequestedTable;
  if (current && insertableTables.includes(current)) return current;
  if (selectedTable && insertableTables.includes(selectedTable)) return selectedTable;
  return insertableTables[0];
}

export const QR_FIELD_LABEL_KEYS: Record<QrFieldKey, string> = {
  invoice_id: "qr-scan-field-invoice-id",
  amount: "qr-scan-field-amount",
  currency: "qr-scan-field-currency",
  due_date: "qr-scan-field-due-date",
  issue_date: "qr-scan-field-issue-date",
  tax_date: "qr-scan-field-tax-date",
  variable_symbol: "qr-scan-field-variable-symbol",
  constant_symbol: "qr-scan-field-constant-symbol",
  specific_symbol: "qr-scan-field-specific-symbol",
  reference: "qr-scan-field-reference",
  iban: "qr-scan-field-iban",
  bic: "qr-scan-field-bic",
  beneficiary_name: "qr-scan-field-beneficiary",
  beneficiary_address: "qr-scan-field-beneficiary-address",
  supplier_ico: "qr-scan-field-supplier-ico",
  supplier_vat_id: "qr-scan-field-supplier-vat-id",
  receipt_id: "qr-scan-field-receipt-id",
  note: "qr-scan-field-note",
  purpose: "qr-scan-field-purpose",
  raw_payload: "qr-scan-field-raw",
};
