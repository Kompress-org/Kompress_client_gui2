import { LinkMode } from "../../tables/lib/linkMode.ts";
import { CompanionRole } from "../../modules/exchange_rates/currencyConversion.ts";
import { normalizeRecordId } from "./openExactRecord.ts";
import type { ResolvedLink } from "./linkVersions.ts";
import type { PinnedLinkField } from "./recordViewPreference.ts";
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

export type EffectivePinnedLinkField = PinnedLinkField & {
  label?: string;
  locked?: boolean;
};

export type UiHelperOwnColumn = {
  column: string;
  label?: string;
};

export type TableUiHelper = {
  linkedFields: Array<PinnedLinkField & { label?: string }>;
  ownColumns: UiHelperOwnColumn[];
};

export type PinnedLinkGroup = {
  linkColumn: string;
  linkLabel: string;
  targetTable: string;
  linkDisplay: string;
  status?: LinkedRowStatus;
  entries: Array<{ sourceColumn: string; label?: string; locked?: boolean; value: string; changed?: boolean; loading?: boolean }>;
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
};

const HIDDEN_LINK_COLUMNS = new Set(["id", "deleted", "row_revision"]);

export function normalizeLinkStatus(raw: string | number | undefined): LinkedRowStatus {
  if (raw === 0 || raw === "CURRENT") return "current";
  if (raw === 1 || raw === "SUPERSEDED") return "superseded";
  if (raw === 2 || raw === "UNAVAILABLE") return "unavailable";
  if (raw === 3 || raw === "DELETED") return "deleted";
  if (raw === 4 || raw === "RESTRICTED") return "restricted";
  return "unavailable";
}

function orderedColumnNames(keys: Iterable<string>, preferredOrder?: readonly string[]): string[] {
  const available = new Set<string>();
  for (const key of keys) {
    if (!HIDDEN_LINK_COLUMNS.has(key)) available.add(key);
  }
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
  const hydratedEntry = form.hydratedLinkData?.[field.dataKey];
  const hydrated = hydratedEntry && hydratedEntry.id === rawId ? hydratedEntry.data : undefined;

  const resolvedEntry: ResolvedLink | undefined = form.resolvedLinks?.[field.dataKey];
  const resolved = resolvedEntry && String(resolvedEntry.id) === rawId ? resolvedEntry : undefined;
  if (resolved) {
    const rawStatus = normalizeLinkStatus(resolved.status);
    const status: LinkedRowStatus = rawStatus === "superseded" && !copied ? "current" : rawStatus;
    const savedData = resolved.saved?.data ?? hydrated ?? {};
    const newer = copied ? resolved.newer ?? null : null;
    const changedFields = newer?.changed_fields ? new Set(newer.changed_fields) : null;
    const keys = [...Object.keys(savedData), ...Object.keys(newer?.data ?? {})];
    const columns = orderedColumnNames(keys, preferred).map((column): LinkedRowColumn => {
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
    const columns = orderedColumnNames(Object.keys(hydrated), preferred).map((column): LinkedRowColumn => ({
      column,
      value: fmt(column, hydrated[column] ?? ""),
    }));
    return { linkColumn: field.dataKey, targetTable, recordId: rawId, status: "current", columns };
  }
  return null;
}

/** Parses a table's `ui_helper` (from TableDetail or blueprint) into Data Menu defaults. */
export function parseTableUiHelper(raw: unknown): TableUiHelper {
  const empty: TableUiHelper = { linkedFields: [], ownColumns: [] };
  if (!raw || typeof raw !== "object") return empty;
  const obj = raw as Record<string, unknown>;
  const items = Array.isArray(obj.data_menu)
    ? obj.data_menu
    : Array.isArray(obj.dataMenu)
      ? obj.dataMenu
      : [];
  const linkedFields: Array<PinnedLinkField & { label?: string }> = [];
  const ownColumns: UiHelperOwnColumn[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    const kind = String(entry.kind ?? "").trim().toLowerCase();
    const rawLabel = typeof entry.label === "string" ? entry.label.trim() : "";
    const label = rawLabel || undefined;
    if (kind === "linked_column") {
      const linkColumn = String(entry.link_column ?? entry.linkColumn ?? "").trim();
      const sourceColumn = String(entry.source_column ?? entry.sourceColumn ?? "").trim();
      if (!linkColumn || !sourceColumn) continue;
      const key = `linked:${linkColumn}\0${sourceColumn}`;
      if (seen.has(key)) continue;
      seen.add(key);
      linkedFields.push(label ? { linkColumn, sourceColumn, label } : { linkColumn, sourceColumn });
    } else if (kind === "column") {
      const column = String(entry.column ?? "").trim();
      if (!column) continue;
      const key = `col:${column}`;
      if (seen.has(key)) continue;
      seen.add(key);
      ownColumns.push(label ? { column, label } : { column });
    }
  }
  return { linkedFields, ownColumns };
}

/** Combines table-level blueprint defaults (locked) with user-pinned columns, deduplicating. */
export function mergePinnedLinkFields(
  defaults: readonly (PinnedLinkField & { label?: string })[],
  userPins: readonly PinnedLinkField[],
): EffectivePinnedLinkField[] {
  if (!defaults.length && !userPins.length) return [];
  const merged: EffectivePinnedLinkField[] = [];
  const seen = new Set<string>();
  for (const item of defaults) {
    const key = `${item.linkColumn}\0${item.sourceColumn}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push({ ...item, locked: true });
  }
  for (const item of userPins) {
    const key = `${item.linkColumn}\0${item.sourceColumn}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}

/** Groups pinned linked-record columns for the current form, formatted for display. */
export function pinnedLinkGroups(
  form: Pick<FormStateShape, "fields" | "values" | "linkDisplayMap" | "resolvedLinks" | "hydratedLinkData">,
  pins: readonly EffectivePinnedLinkField[],
  formatter: TargetTableFormatter = {},
  linkDisplayByKey?: Record<string, string>,
): PinnedLinkGroup[] {
  if (!pins.length) return [];
  const groups = new Map<string, PinnedLinkGroup>();
  const snapshots = new Map<string, LinkedRowSnapshot | null>();
  for (const pin of pins) {
    const fieldIndex = form.fields.findIndex((field) => field.dataKey === pin.linkColumn && field.isLink);
    if (fieldIndex < 0) continue;
    const field = form.fields[fieldIndex];
    const rawId = linkFieldRawId(form, field.dataKey);
    if (!snapshots.has(field.dataKey)) {
      snapshots.set(field.dataKey, linkedRowSnapshot(form, field, formatter));
    }
    const snapshot = snapshots.get(field.dataKey) ?? null;
    let group = groups.get(field.dataKey);
    if (!group) {
      group = {
        linkColumn: field.dataKey,
        linkLabel: field.originalDisplayName,
        targetTable: field.linkTargetTable ?? field.columnInfo?.link_target ?? "",
        linkDisplay: linkDisplayByKey?.[field.dataKey] ?? (form.linkDisplayMap[fieldIndex] || rawId),
        ...(snapshot ? { status: snapshot.status } : {}),
        entries: [],
      };
      groups.set(field.dataKey, group);
    }
    const found = snapshot?.columns.find((col) => col.column === pin.sourceColumn);
    const meta = {
      sourceColumn: pin.sourceColumn,
      ...(pin.label ? { label: pin.label } : {}),
      ...(pin.locked ? { locked: true } : {}),
    };
    if (found) {
      group.entries.push({ ...meta, value: found.value, changed: found.changed });
    } else if (rawId && !snapshot) {
      group.entries.push({ ...meta, value: "…", loading: true });
    } else {
      group.entries.push({ ...meta, value: "" });
    }
  }
  return [...groups.values()];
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
