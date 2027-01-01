import { LinkMode } from "../../tables/lib/linkMode.ts";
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

export function acceptedLinkValues(link: ResolvedLink | null | undefined, selectedId?: string) {
  if (!link?.accepted || normalizeRecordId(selectedId) !== String(link.id)) return null;
  const status = normalizeLinkStatus(link.status);
  return status === "restricted" || status === "unavailable" ? null : link.accepted;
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
    const savedData = resolved.effective?.data ?? hydrated ?? {};
    const update = copied ? resolved.available_update ?? null : null;
    const changedFields = update?.changed_fields ? new Set(update.changed_fields) : null;
    const keys = [...Object.keys(savedData), ...Object.keys(update?.data ?? {})];
    const columns = allowed(keys).map((column): LinkedRowColumn => {
      const savedRaw = String(savedData[column] ?? "");
      const saved = fmt(column, savedRaw);
      if (update) {
        const currentRaw = String(update.data[column] ?? "");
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
