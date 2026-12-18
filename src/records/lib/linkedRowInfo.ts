import { LinkMode } from "../../tables/lib/linkMode.ts";
import { CompanionRole } from "../../modules/exchange_rates/currencyConversion.ts";
import { normalizeRecordId } from "./openExactRecord.ts";
import type { ResolvedLink } from "./linkVersions.ts";
import type { FieldDefinition, FormStateShape } from "./state.ts";

export type LinkedRowStatus = "current" | "superseded" | "unavailable" | "deleted" | "restricted";

export type LinkedRowColumn = {
  column: string;
  value: string;
  changed?: boolean;
};

export type LinkedRowSnapshot = {
  linkColumn: string;
  targetTable: string;
  recordId: string;
  status: LinkedRowStatus;
  columns: LinkedRowColumn[];
};

export type ConversionFieldGroup = {
  amountKey: string;
  convertedKey?: string;
  proofKey?: string;
};

export type ConversionEvidenceInfo = {
  evidenceId: string;
  originalAmount: string;
  originalCurrency: string;
  convertedAmount: string;
  convertedCurrency: string;
  basisDate: string;
  rateDate: string;
  sourceId: string;
  accountingUnits: string;
  foreignUnits: string;
  foreignCurrency: string;
  selectionReason: string;
};

export type AccountingPeriodSummary = {
  id?: string;
  start: string;
  end: string;
  status: "open" | "closed";
};

export type TargetTableFormatter = {
  formatField?: (table: string, column: string, value: string) => string;
  tableColumns?: (table: string) => readonly string[];
  allowColumn?: (table: string, column: string) => boolean;
};

const HIDDEN_LINK_COLUMNS = new Set(["id", "deleted", "created_at", "row_revision"]);

export function canPinLinkedColumn(table: string, column: string, formatter: TargetTableFormatter) {
  return !HIDDEN_LINK_COLUMNS.has(column) && (formatter.allowColumn?.(table, column) ?? true);
}

export function normalizeLinkStatus(raw: string | number | undefined): LinkedRowStatus {
  if (raw === 0 || raw === "CURRENT") return "current";
  if (raw === 1 || raw === "SUPERSEDED") return "superseded";
  if (raw === 2 || raw === "UNAVAILABLE") return "unavailable";
  if (raw === 3 || raw === "DELETED") return "deleted";
  if (raw === 4 || raw === "RESTRICTED") return "restricted";
  return "unavailable";
}

function orderedColumnNames(keys: Iterable<string>, preferredOrder?: readonly string[]): string[] {
  const available = new Set(keys);
  const ordered: string[] = [];
  if (preferredOrder) {
    for (const column of preferredOrder) {
      if (available.delete(column)) ordered.push(column);
    }
  }
  ordered.push(...[...available].sort((a, b) => a.localeCompare(b)));
  return ordered;
}

function linkFieldRawId(form: Pick<FormStateShape, "fields" | "values">, linkColumn: string): string {
  const index = form.fields.findIndex((field) => field.dataKey === linkColumn);
  if (index < 0) return "";
  const raw = (form.values[index] ?? "").trim();
  return normalizeRecordId(raw) ?? raw;
}

/** Resolves the target-row snapshot for a link column from saved `resolvedLinks` or live `hydratedLinkData`. */
export function linkedRowSnapshot(
  form: Pick<FormStateShape, "fields" | "values" | "resolvedLinks" | "hydratedLinkData">,
  field: FieldDefinition,
  formatter: TargetTableFormatter = {},
): LinkedRowSnapshot | null {
  if (!field.isLink) return null;
  const rawId = linkFieldRawId(form, field.dataKey);
  if (!rawId) return null;
  const targetTable = field.linkTargetTable ?? field.columnInfo?.link_target ?? "";
  const copied = field.linkMode === LinkMode.Copied || field.columnInfo?.link_mode === "copied";
  const fmt = (column: string, raw: string) =>
    raw && formatter.formatField && targetTable ? formatter.formatField(targetTable, column, raw) : raw;
  const preferred = targetTable && formatter.tableColumns ? formatter.tableColumns(targetTable) : undefined;
  const allowed = (keys: string[]) => orderedColumnNames(keys, preferred).filter((key) => canPinLinkedColumn(targetTable, key, formatter));
  const hydratedEntry = form.hydratedLinkData?.[field.dataKey];
  const hydrated = hydratedEntry && hydratedEntry.id === rawId ? hydratedEntry.data : undefined;

  const resolvedEntry: ResolvedLink | undefined = form.resolvedLinks?.[field.dataKey];
  const resolved = resolvedEntry && String(resolvedEntry.id) === rawId ? resolvedEntry : undefined;
  if (resolved) {
    const rawStatus = normalizeLinkStatus(resolved.status);
    const status: LinkedRowStatus = rawStatus === "superseded" && !copied ? "current" : rawStatus;
    if (status === "restricted" || status === "deleted" || status === "unavailable") {
      return { linkColumn: field.dataKey, targetTable, recordId: rawId, status, columns: [] };
    }
    const savedData = resolved.saved?.data ?? hydrated ?? {};
    const newer = copied ? resolved.newer ?? null : null;
    const changedFields = newer?.changed_fields ? new Set(newer.changed_fields) : null;
    const keys = [...Object.keys(savedData), ...Object.keys(newer?.data ?? {})];
    const columns = allowed(keys).map((column): LinkedRowColumn => {
      const savedRaw = String(savedData[column] ?? "");
      const saved = fmt(column, savedRaw);
      if (newer) {
        const currentRaw = String(newer.data?.[column] ?? "");
        const changed = changedFields ? changedFields.has(column) : savedRaw !== currentRaw;
        if (changed) {
          const current = fmt(column, currentRaw);
          return { column, value: `${saved || "—"} → ${current || "—"}`, changed: true };
        }
      }
      return { column, value: saved };
    });
    return { linkColumn: field.dataKey, targetTable, recordId: rawId, status, columns };
  }

  if (hydrated) {
    const columns = allowed(Object.keys(hydrated)).map((column): LinkedRowColumn => ({
      column,
      value: fmt(column, hydrated[column] ?? ""),
    }));
    return { linkColumn: field.dataKey, targetTable, recordId: rawId, status: "current", columns };
  }
  return null;
}

/** Finds the money-conversion group for a field, if it participates in one. */
export function conversionGroupForField(fields: readonly FieldDefinition[], fieldIndex: number): ConversionFieldGroup | null {
  const field = fields[fieldIndex];
  if (!field) return null;
  let amountKey: string | null = null;
  if (
    field.generatedFrom
    && (
      field.generatedRole === CompanionRole.Converted
      || field.generatedRole === CompanionRole.Conversion
      || field.generatedRole === CompanionRole.RateMode
      || field.generatedRole === CompanionRole.RateDate
      || field.generatedRole === CompanionRole.Rate
    )
  ) {
    amountKey = field.generatedFrom;
  } else if (fields.some((c) => c.generatedFrom === field.dataKey && (c.generatedRole === CompanionRole.Converted || c.generatedRole === CompanionRole.Conversion))) {
    amountKey = field.dataKey;
  }
  if (!amountKey) return null;
  const companion = (role: CompanionRole) =>
    fields.find((c) => c.generatedFrom === amountKey && c.generatedRole === role)?.dataKey;
  return {
    amountKey,
    convertedKey: companion(CompanionRole.Converted),
    proofKey: companion(CompanionRole.Conversion),
  };
}

/** Normalizes one `exchangeRatesApi.listEvidence` item for display. */
export function normalizeConversionEvidence(item: any): ConversionEvidenceInfo | null {
  if (!item || typeof item !== "object") return null;
  const evidenceId = String(item.evidence_id ?? item.evidenceId ?? "").trim();
  if (!evidenceId) return null;
  return {
    evidenceId,
    originalAmount: String(item.original?.amount ?? ""),
    originalCurrency: String(item.original?.currency ?? ""),
    convertedAmount: String(item.converted?.amount ?? ""),
    convertedCurrency: String(item.converted?.currency ?? ""),
    basisDate: String(item.conversion_basis_date ?? item.conversionBasisDate ?? ""),
    rateDate: String(item.rate_date ?? item.rateDate ?? ""),
    sourceId: String(item.source_id ?? item.sourceId ?? ""),
    accountingUnits: String(item.accounting_units ?? item.accountingUnits ?? ""),
    foreignUnits: String(item.foreign_units ?? item.foreignUnits ?? ""),
    foreignCurrency: String(item.foreign_currency ?? item.foreignCurrency ?? ""),
    selectionReason: String(item.selection_reason ?? item.selectionReason ?? ""),
  };
}

/** Returns the accounting period summary only when it applies to the active field. */
export function accountingPeriodForField(
  tableName: string,
  fieldKey: string,
  fieldValue: string,
  accountingDateColumn: string | undefined,
  period: AccountingPeriodSummary | null | undefined,
): AccountingPeriodSummary | null {
  if (!period) return null;
  if (tableName === "journal_books" && fieldKey === "accounting_period_id") {
    const id = fieldValue.trim();
    return id && period.id && id === period.id ? period : null;
  }
  return accountingDateColumn && fieldKey === accountingDateColumn ? period : null;
}
