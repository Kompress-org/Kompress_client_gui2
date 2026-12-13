import { translate as tr } from "@/i18n";
import type { EffectiveCarryRules } from "../../tables/lib/carryMappings.ts";
import { LinkMode } from "../../tables/lib/linkMode.ts";
import { CompanionRole } from "../../modules/exchange_rates/currencyConversion.ts";
import { formatTemporal } from "../../shared/temporal/temporal.ts";
import {
  carryRuleSummary,
  classifyFieldOrigin,
  coupledLinkedColumns,
  downstreamScriptTargets,
  fieldDetails,
  linkedFieldSource,
  scriptInputEntries,
  validationRuleLines,
  type SourceFormula,
} from "./fieldInfo.ts";
import { normalizeRecordId } from "./openExactRecord.ts";
import type { ResolvedLink } from "./linkVersions.ts";
import { isLinkFieldPinned, type PinnedLinkField } from "./recordDataMenuPreference.ts";
import type { FieldDefinition, FormStateShape } from "./state.ts";

export type DataMenuTone = "default" | "muted" | "warning" | "success" | "destructive";

export type DataMenuRow = {
  key: string;
  label: string;
  value: string;
  tone?: DataMenuTone;
  mono?: boolean;
  suffix?: string;
  jumpDataKey?: string;
  columnLinks?: Array<{ name: string; dataKey: string }>;
};

export type LinkedRowStatus = "current" | "superseded" | "unavailable" | "deleted" | "restricted";

export type LinkedRowColumnValue = {
  column: string;
  value: string;
  changed?: boolean;
  savedValue?: string;
  currentValue?: string;
};

export type LinkedRowSnapshot = {
  linkColumn: string;
  targetTable: string;
  recordId: string;
  copied: boolean;
  status: LinkedRowStatus;
  savedVersion?: string;
  currentVersion?: string;
  columns: LinkedRowColumnValue[];
};

export type PinnedDataMenuEntry = {
  linkColumn: string;
  sourceColumn: string;
  value: string;
  changed?: boolean;
  loading?: boolean;
};

export type PinnedDataMenuGroup = {
  linkColumn: string;
  linkLabel: string;
  targetTable: string;
  linkDisplay: string;
  /** Set once the target row is known; `undefined` while it is still loading or the link is empty. */
  status?: LinkedRowStatus;
  entries: PinnedDataMenuEntry[];
};

export type LinkedRowMenuSection = {
  linkColumn: string;
  targetTable: string;
  recordId: string;
  status: LinkedRowStatus;
  rows: Array<LinkedRowColumnValue & { pinned: boolean }>;
};

export type ConversionFieldGroup = {
  amountKey: string;
  convertedKey?: string;
  proofKey?: string;
  modeKey?: string;
  rateDateKey?: string;
  rateKey?: string;
};

export type ConversionEvidenceInfo = {
  evidenceId: string;
  columnName: string;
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

export type AccountingPeriodMenuInfo = {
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

function normalizeLinkStatus(raw: string | number | undefined): LinkedRowStatus {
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
  return normalizeRecordId((form.values[index] ?? "").trim()) ?? (form.values[index] ?? "").trim();
}

/**
 * Resolves the live target-row snapshot for a link column from saved `resolvedLinks` or hydrated link data.
 * A resolved link whose saved row is absent (deleted, restricted, unavailable) still yields a snapshot,
 * so its status is shown; its columns then come from hydrated data when that row is known.
 */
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
  const fmt = (column: string, raw: string) => {
    if (!raw) return "";
    return formatter.formatField && targetTable ? formatter.formatField(targetTable, column, raw) : raw;
  };
  const preferred = targetTable && formatter.tableColumns ? formatter.tableColumns(targetTable) : undefined;
  const hydratedEntry = form.hydratedLinkData?.[field.dataKey];
  const hydrated = hydratedEntry && hydratedEntry.id === rawId ? hydratedEntry.data : undefined;

  const resolvedEntry: ResolvedLink | undefined = form.resolvedLinks?.[field.dataKey];
  const resolved = resolvedEntry && String(resolvedEntry.id) === rawId ? resolvedEntry : undefined;
  if (resolved) {
    const rawStatus = normalizeLinkStatus(resolved.status);
    // A lookup always reads the current row, so only a copied link can be behind.
    const status: LinkedRowStatus = rawStatus === "superseded" && !copied ? "current" : rawStatus;
    const savedData = resolved.saved?.data ?? hydrated ?? {};
    const newer = copied ? resolved.newer ?? null : null;
    const changedFields = newer?.changed_fields ? new Set(newer.changed_fields) : null;
    const keys = [...Object.keys(savedData), ...Object.keys(newer?.data ?? {})];
    const columns = orderedColumnNames(keys, preferred).map((column): LinkedRowColumnValue => {
      const savedRaw = String(savedData[column] ?? "");
      const saved = fmt(column, savedRaw);
      if (newer) {
        const currentRaw = String(newer.data?.[column] ?? "");
        const changed = changedFields ? changedFields.has(column) : savedRaw !== currentRaw;
        if (changed) {
          const current = fmt(column, currentRaw);
          return {
            column,
            value: `${saved || "—"} → ${current || "—"}`,
            changed: true,
            savedValue: saved,
            currentValue: current,
          };
        }
      }
      return { column, value: saved };
    });
    const savedVersion = resolved.saved?.version;
    return {
      linkColumn: field.dataKey,
      targetTable,
      recordId: rawId,
      copied,
      status,
      ...(copied && savedVersion !== undefined && savedVersion !== null ? { savedVersion: String(savedVersion) } : {}),
      ...(newer?.version !== undefined && newer?.version !== null ? { currentVersion: String(newer.version) } : {}),
      columns,
    };
  }

  if (hydrated) {
    const columns = orderedColumnNames(Object.keys(hydrated), preferred).map((column): LinkedRowColumnValue => ({
      column,
      value: fmt(column, hydrated[column] ?? ""),
    }));
    return {
      linkColumn: field.dataKey,
      targetTable,
      recordId: rawId,
      copied,
      status: "current",
      columns,
    };
  }

  return null;
}

/** Builds persistent table-level Data Menu groups for pinned linked-record columns. */
export function buildPinnedDataMenuGroups(
  form: Pick<FormStateShape, "fields" | "values" | "linkDisplayMap" | "resolvedLinks" | "hydratedLinkData">,
  pins: readonly PinnedLinkField[],
  formatter: TargetTableFormatter = {},
  linkDisplayByKey?: Record<string, string>,
): PinnedDataMenuGroup[] {
  if (!pins.length) return [];
  const groups = new Map<string, PinnedDataMenuGroup>();
  const snapshots = new Map<string, LinkedRowSnapshot | null>();
  for (const pin of pins) {
    const fieldIndex = form.fields.findIndex((field) => field.dataKey === pin.linkColumn && field.isLink);
    if (fieldIndex < 0) continue;
    const field = form.fields[fieldIndex];
    const targetTable = field.linkTargetTable ?? field.columnInfo?.link_target ?? "";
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
        targetTable,
        linkDisplay: linkDisplayByKey?.[field.dataKey] ?? (form.linkDisplayMap[fieldIndex] || rawId),
        ...(snapshot ? { status: snapshot.status } : {}),
        entries: [],
      };
      groups.set(field.dataKey, group);
    }
    const found = snapshot?.columns.find((col) => col.column === pin.sourceColumn);
    if (found) {
      group.entries.push({
        linkColumn: pin.linkColumn,
        sourceColumn: pin.sourceColumn,
        value: found.value,
        changed: found.changed,
      });
    } else if (rawId && !snapshot) {
      group.entries.push({
        linkColumn: pin.linkColumn,
        sourceColumn: pin.sourceColumn,
        value: "…",
        loading: true,
      });
    } else {
      group.entries.push({
        linkColumn: pin.linkColumn,
        sourceColumn: pin.sourceColumn,
        value: "",
      });
    }
  }
  return [...groups.values()];
}

/** Finds the money-conversion companion group for a field, if it participates in a conversion. */
export function conversionGroupForField(
  fields: readonly FieldDefinition[],
  fieldIndex: number,
): ConversionFieldGroup | null {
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
  } else {
    const hasCompanion = fields.some(
      (candidate) => candidate.generatedFrom === field.dataKey
        && (candidate.generatedRole === CompanionRole.Converted || candidate.generatedRole === CompanionRole.Conversion),
    );
    if (hasCompanion) amountKey = field.dataKey;
  }
  if (!amountKey) return null;
  const companion = (role: CompanionRole) =>
    fields.find((candidate) => candidate.generatedFrom === amountKey && candidate.generatedRole === role)?.dataKey;
  return {
    amountKey,
    convertedKey: companion(CompanionRole.Converted),
    proofKey: companion(CompanionRole.Conversion),
    modeKey: companion(CompanionRole.RateMode),
    rateDateKey: companion(CompanionRole.RateDate),
    rateKey: companion(CompanionRole.Rate),
  };
}

/** Normalizes one item from `exchangeRatesApi.listEvidence` into a typed summary. */
export function normalizeConversionEvidence(item: any): ConversionEvidenceInfo | null {
  if (!item || typeof item !== "object") return null;
  const evidenceId = String(item.evidence_id ?? item.evidenceId ?? "").trim();
  if (!evidenceId) return null;
  return {
    evidenceId,
    columnName: String(item.column_name ?? item.columnName ?? ""),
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

function sourceFormulaText(source: SourceFormula): string {
  const preview = source.readableFormula ?? source.script;
  return preview.replace(/\s+/g, " ").trim();
}

export function linkStatusLabel(status: LinkedRowStatus): { text: string; tone: DataMenuTone } {
  switch (status) {
    case "current":
      return { text: tr("data-menu-status-current"), tone: "default" };
    case "superseded":
      return { text: tr("field-summary-newer-version"), tone: "warning" };
    case "deleted":
      return { text: tr("data-menu-status-deleted"), tone: "destructive" };
    case "restricted":
      return { text: tr("data-menu-status-restricted"), tone: "warning" };
    case "unavailable":
      return { text: tr("data-menu-status-unavailable"), tone: "muted" };
  }
}

function ledgerSign(operation: "add" | "sub" | "boolean" | "enum", direction: "in" | "out"): string {
  if (operation === "add") return "+";
  if (operation === "sub") return "−";
  return direction === "in" ? "←" : "→";
}

function originRowValue(field: FieldDefinition): string | null {
  const kind = classifyFieldOrigin(field);
  const details = fieldDetails(field);
  switch (kind) {
    case "plain":
      return null;
    case "link-lookup":
      return tr("field-summary-lookup", { table: details.link?.table ?? "?" });
    case "link-copied":
      return tr("field-summary-copied", { table: details.link?.table ?? "?" });
    case "linked-value":
      // The Source row names the link and column, with a jump to the link.
      return null;
    case "script-strict":
      return tr(details.script?.clientEvaluable === false ? "field-summary-formula-server" : "field-summary-formula-locked");
    case "script-overridable":
      return tr("field-summary-auto-editable");
    case "child-reference":
      return details.childReferencePath
        ? tr("field-summary-children", { table: details.childReferencePath })
        : tr("field-tag-children");
    case "ledger":
      return tr("field-summary-ledger");
    case "fx":
      return tr("field-summary-fx");
    case "readonly":
      return tr("field-summary-readonly");
  }
}

function editabilityRowValue(editability: ReturnType<typeof fieldDetails>["editability"], filterLocked: boolean): string | null {
  if (filterLocked) return tr("field-inspector-locked");
  switch (editability) {
    case "editable":
      return null;
    case "auto-editable":
      return tr("field-inspector-auto-editable");
    case "read-only":
      return tr("field-inspector-read-only");
    case "locked":
      return tr("field-inspector-locked");
  }
}

function conversionProofRows(evidence: ConversionEvidenceInfo): DataMenuRow[] {
  const rows: DataMenuRow[] = [];
  if (evidence.originalAmount) {
    rows.push({
      key: "fx-original",
      label: tr("data-menu-fx-original"),
      value: `${evidence.originalAmount}${evidence.originalCurrency ? ` ${evidence.originalCurrency}` : ""}`,
      mono: true,
    });
  }
  if (evidence.convertedAmount) {
    rows.push({
      key: "fx-converted",
      label: tr("data-menu-fx-converted"),
      value: `${evidence.convertedAmount}${evidence.convertedCurrency ? ` ${evidence.convertedCurrency}` : ""}`,
      mono: true,
    });
  }
  if (evidence.foreignUnits && evidence.accountingUnits) {
    const foreignUnit = evidence.foreignCurrency ? ` ${evidence.foreignCurrency}` : "";
    const targetUnit = evidence.convertedCurrency ? ` ${evidence.convertedCurrency}` : "";
    rows.push({
      key: "fx-rate",
      label: tr("data-menu-fx-rate"),
      value: `${evidence.foreignUnits}${foreignUnit} = ${evidence.accountingUnits}${targetUnit}`,
      mono: true,
    });
  }
  if (evidence.basisDate) {
    rows.push({
      key: "fx-basis-date",
      label: tr("data-menu-fx-basis-date"),
      value: formatTemporal(evidence.basisDate),
    });
  }
  if (evidence.rateDate) {
    rows.push({
      key: "fx-rate-date",
      label: tr("data-menu-fx-rate-date"),
      value: formatTemporal(evidence.rateDate),
    });
  }
  if (evidence.sourceId) {
    rows.push({
      key: "fx-source",
      label: tr("data-menu-fx-source"),
      value: evidence.sourceId,
    });
  }
  if (evidence.selectionReason) {
    rows.push({
      key: "fx-reason",
      label: tr("conversion-reason"),
      value: evidence.selectionReason,
    });
  }
  rows.push({
    key: "fx-proof-id",
    label: tr("data-menu-fx-proof"),
    value: `#${evidence.evidenceId}`,
    mono: true,
  });
  return rows;
}

export type BuildFieldDataMenuInput = {
  form: Pick<FormStateShape, "tableName" | "fields" | "values" | "linkDisplayMap" | "resolvedLinks" | "hydratedLinkData" | "carry">;
  fieldIndex: number;
  valuesByKey: Record<string, string>;
  linkDisplayByKey: Record<string, string>;
  modifiedKeys: ReadonlySet<string>;
  facts: Array<[string, string]>;
  override?: { expected?: string; actual?: string } | null;
  filterLocked?: boolean;
  carry?: EffectiveCarryRules | null;
  pinnedFields?: readonly PinnedLinkField[];
  formatter?: TargetTableFormatter;
  accountingPeriod?: AccountingPeriodMenuInfo | null;
  accountingDateColumn?: string;
  conversionEvidence?: ConversionEvidenceInfo | null;
  conversionEvidenceLoading?: boolean;
};

export type BuiltFieldDataMenu = {
  rows: DataMenuRow[];
  linkedRow: LinkedRowMenuSection | null;
};

/**
 * Builds the live bottom-right Data Menu rows for the active field,
 * mirroring `../client`'s `semantic_data_menu` + `column_info_menu` + `conversion_info`.
 */
export function buildFieldDataMenu(input: BuildFieldDataMenuInput): BuiltFieldDataMenu {
  const {
    form, fieldIndex, valuesByKey, linkDisplayByKey, modifiedKeys, facts,
    override, filterLocked = false, carry, pinnedFields, formatter,
    accountingPeriod, accountingDateColumn, conversionEvidence, conversionEvidenceLoading,
  } = input;
  const field = form.fields[fieldIndex];
  if (!field) return { rows: [], linkedRow: null };

  const details = fieldDetails(field);
  const nameOf = (dataKey: string) =>
    form.fields.find((candidate) => candidate.dataKey === dataKey)?.originalDisplayName ?? dataKey;
  const hasField = (dataKey: string) => form.fields.some((candidate) => candidate.dataKey === dataKey);
  const rows: DataMenuRow[] = [];

  // 1. FX conversion proof rows (when active field participates in a conversion with saved proof)
  const conversionGroup = conversionGroupForField(form.fields, fieldIndex);
  const proofId = conversionGroup?.proofKey ? (valuesByKey[conversionGroup.proofKey] ?? "").trim() : "";
  if (conversionGroup && proofId) {
    if (conversionEvidence && conversionEvidence.evidenceId === proofId) {
      rows.push(...conversionProofRows(conversionEvidence));
    } else if (conversionEvidenceLoading) {
      rows.push({
        key: "fx-loading",
        label: tr("data-menu-status"),
        value: tr("common-loading"),
        tone: "muted",
      });
    }
  }

  // 2. Accounting period context (journal_books.accounting_period_id or table's accounting date column)
  const isPeriodIdField = form.tableName === "journal_books" && field.dataKey === "accounting_period_id";
  const isAccountingDateField = !!accountingDateColumn && field.dataKey === accountingDateColumn;
  // The id column names one period, so only that period's details describe it.
  const periodIdValue = isPeriodIdField ? (valuesByKey[field.dataKey] ?? "").trim() : "";
  const periodMatches = isPeriodIdField
    ? !!periodIdValue && !!accountingPeriod?.id && periodIdValue === accountingPeriod.id
    : isAccountingDateField;
  if (periodMatches && accountingPeriod) {
    rows.push({
      key: "accounting-period",
      label: tr("data-menu-accounting-period"),
      value: `${formatTemporal(accountingPeriod.start)} – ${formatTemporal(accountingPeriod.end)} · ${accountingPeriod.status === "open" ? tr("data-menu-period-open") : tr("data-menu-period-closed")}`,
      tone: accountingPeriod.status === "closed" ? "warning" : "default",
    });
  }

  // 3. Declared type
  const typeText = field.fieldType || field.dataType;
  if (typeText) {
    rows.push({
      key: "type",
      label: tr("data-menu-type"),
      value: details.fixedCurrency ? `${typeText} · ${details.fixedCurrency}` : typeText,
      mono: true,
    });
  } else if (details.fixedCurrency) {
    rows.push({
      key: "fixed-currency",
      label: tr("data-menu-fixed-currency"),
      value: details.fixedCurrency,
      mono: true,
    });
  }

  // 4. Live semantic facts (weekday, day of year, timezone, phone country/code/type, IBAN bank, email domain, GTIN, card brand)
  for (const [label, value] of facts) {
    rows.push({
      key: `fact:${label}`,
      label,
      value,
      tone: label === tr("ui-corrected-value") ? "warning" : "default",
    });
  }

  // 5. Origin, editability, flags
  const origin = originRowValue(field);
  if (origin) {
    rows.push({ key: "origin", label: tr("data-menu-origin"), value: origin });
  }
  const editability = editabilityRowValue(details.editability, filterLocked);
  if (editability) {
    rows.push({ key: "editability", label: tr("data-menu-editability"), value: editability });
  }
  const flags: string[] = [];
  if (details.unique) flags.push(tr("field-inspector-unique"));
  if (details.rounded) flags.push(tr("field-inspector-rounded"));
  if (flags.length > 0) {
    rows.push({ key: "flags", label: tr("data-menu-flags"), value: flags.join(" · ") });
  }

  // 6. Script / formula + live inputs + override diff
  if (details.script) {
    if (details.script.description) {
      rows.push({ key: "script-desc", label: tr("data-menu-description"), value: details.script.description });
    }
    const formulaPreview = field.columnInfo?.script?.formula_preview || details.script.readableFormula;
    if (formulaPreview) {
      rows.push({ key: "script-formula", label: tr("data-menu-formula"), value: formulaPreview, mono: true });
    }
    const inputs = scriptInputEntries(field, { valuesByKey, linkDisplayByKey, modifiedKeys })
      .filter((entry) => !entry.isEffect);
    inputs.forEach((inputEntry, idx) => {
      const valueText = inputEntry.value === undefined
        ? (inputEntry.columnKey ? "—" : tr("field-inspector-input-related"))
        : inputEntry.value || "—";
      const labelName = inputEntry.columnKey ? nameOf(inputEntry.columnKey) : inputEntry.label;
      rows.push({
        key: `script-input:${idx}`,
        label: tr("data-menu-input"),
        value: `${labelName} = ${valueText}`,
        tone: inputEntry.modified ? "warning" : "default",
        mono: true,
        suffix: inputEntry.modified ? tr("field-inspector-input-modified") : undefined,
        jumpDataKey: inputEntry.columnKey && hasField(inputEntry.columnKey) ? inputEntry.columnKey : undefined,
      });
      if (inputEntry.sourceScript) {
        const src = inputEntry.sourceScript;
        rows.push({
          key: `script-input-src:${idx}`,
          label: tr("data-menu-source-formula"),
          value: `${src.table === form.tableName ? src.column : `${src.table}.${src.column}`}: ${sourceFormulaText(src)}`,
          mono: true,
          tone: "muted",
        });
      }
    });
    if (override?.expected !== undefined) {
      rows.push({
        key: "override-expected",
        label: tr("field-inspector-calculated").replace(/:$/, ""),
        value: override.expected,
        mono: true,
      });
      rows.push({
        key: "override-current",
        label: tr("field-inspector-current").replace(/:$/, ""),
        value: override.actual ?? valuesByKey[field.dataKey] ?? "",
        mono: true,
        tone: "warning",
      });
    }
  }

  // 7. Link field metadata & linked target-row preview
  let linkedRow: LinkedRowMenuSection | null = null;
  if (field.isLink) {
    if (details.linkDisplayScript) {
      rows.push({
        key: "link-display-script",
        label: tr("data-menu-source-formula"),
        value: `${details.linkDisplayScript.table}.${details.linkDisplayScript.column}: ${sourceFormulaText(details.linkDisplayScript)}`,
        mono: true,
        tone: "muted",
      });
    }
    const coupled = coupledLinkedColumns(field, form.fields);
    if (coupled.length > 0) {
      rows.push({
        key: "also-fills",
        label: tr("field-inspector-also-fills"),
        value: coupled.map((col) => col.name).join(", "),
        columnLinks: coupled,
      });
    }
    const snapshot = linkedRowSnapshot(form, field, formatter);
    if (snapshot) {
      if (snapshot.copied && snapshot.savedVersion) {
        rows.push({
          key: "link-saved-version",
          label: tr("data-menu-saved-version"),
          value: `v${snapshot.savedVersion}`,
          mono: true,
        });
      }
      const status = linkStatusLabel(snapshot.status);
      if (snapshot.status !== "current" || snapshot.copied) {
        rows.push({
          key: "link-status",
          label: tr("data-menu-status"),
          value: status.text,
          tone: status.tone,
        });
      }
      if (snapshot.currentVersion) {
        rows.push({
          key: "link-current-version",
          label: tr("data-menu-current-version"),
          value: `v${snapshot.currentVersion}`,
          mono: true,
          tone: "warning",
        });
      }
      if (snapshot.columns.length > 0) {
        linkedRow = {
          linkColumn: field.dataKey,
          targetTable: snapshot.targetTable,
          recordId: snapshot.recordId,
          status: snapshot.status,
          rows: snapshot.columns.map((col) => ({
            ...col,
            pinned: isLinkFieldPinned(pinnedFields, field.dataKey, col.column),
          })),
        };
      }
    }
  }

  // 8. Linked value (projected column from a link)
  const linked = linkedFieldSource(field);
  if (linked) {
    rows.push({
      key: "linked-source",
      label: tr("data-menu-source"),
      value: `${nameOf(linked.linkColumn)} → ${linked.source}`,
      mono: true,
      jumpDataKey: hasField(linked.linkColumn) ? linked.linkColumn : undefined,
    });
    const parentResolved = form.resolvedLinks?.[linked.linkColumn];
    if (linked.mode === LinkMode.Copied && parentResolved && normalizeLinkStatus(parentResolved.status) === "superseded") {
      rows.push({
        key: "linked-status",
        label: tr("data-menu-status"),
        value: tr("field-summary-newer-version"),
        tone: "warning",
      });
    }
    if (linked.sourceScript) {
      rows.push({
        key: "linked-source-formula",
        label: tr("data-menu-source-formula"),
        value: sourceFormulaText(linked.sourceScript),
        mono: true,
        tone: "muted",
      });
    }
    if (!details.script && override?.expected !== undefined) {
      rows.push({
        key: "copied-expected",
        label: tr("field-inspector-copied").replace(/:$/, ""),
        value: override.expected,
        mono: true,
      });
      rows.push({
        key: "copied-current",
        label: tr("field-inspector-current").replace(/:$/, ""),
        value: override.actual ?? valuesByKey[field.dataKey] ?? "",
        mono: true,
        tone: "warning",
      });
    }
  }

  // 9. Used by, ledger sources/targets, conversion inputs, child table
  const usedBy = downstreamScriptTargets(field).map((dataKey) => ({ dataKey, name: nameOf(dataKey) }));
  if (usedBy.length > 0) {
    rows.push({
      key: "used-by",
      label: tr("field-inspector-used-by"),
      value: usedBy.map((col) => col.name).join(", "),
      columnLinks: usedBy,
    });
  }

  for (const [idx, source] of (details.ledgerSources ?? []).entries()) {
    const sign = ledgerSign(source.operation, "in");
    rows.push({
      key: `ledger-source:${idx}`,
      label: tr("data-menu-ledger-source"),
      value: `${sign} ${source.table}.${source.column} (${tr("field-inspector-via", { link: source.linkColumn })})`,
      mono: true,
      tone: source.operation === "add" ? "success" : source.operation === "sub" ? "destructive" : "default",
    });
  }
  for (const [idx, target] of (details.ledgerTargets ?? []).entries()) {
    const sign = ledgerSign(target.operation, "out");
    rows.push({
      key: `ledger-target:${idx}`,
      label: tr("field-inspector-updates-ledgers"),
      value: `${sign} ${target.targetTable}.${target.targetColumn}${target.linkColumn ? ` (${tr("field-inspector-via", { link: target.linkColumn })})` : ""}`,
      mono: true,
      tone: target.operation === "add" ? "success" : target.operation === "sub" ? "destructive" : "default",
    });
  }
  if (details.booleanLedger) {
    rows.push({
      key: "boolean-ledger",
      label: tr("data-menu-boolean-ledger"),
      value: details.booleanLedger,
      mono: true,
    });
  }
  if (details.conversionInputs.length > 0) {
    const inputCols = details.conversionInputs.map((dataKey) => ({ dataKey, name: nameOf(dataKey) }));
    rows.push({
      key: "conversion-inputs",
      label: tr("field-inspector-conversion-inputs"),
      value: inputCols.map((col) => col.name).join(", "),
      columnLinks: inputCols,
    });
  }
  if (details.childReferencePath) {
    rows.push({
      key: "child-table",
      label: tr("data-menu-child-table"),
      value: details.childReferencePath,
      mono: true,
    });
  }

  // 10. Validation rules & carry rule
  const rules = validationRuleLines(field);
  if (rules.length > 0) {
    rows.push({
      key: "rules",
      label: tr("data-menu-rules"),
      value: rules.join(" · "),
    });
  }
  const carryText = carryRuleSummary(field, carry);
  if (carryText) {
    rows.push({
      key: "carry",
      label: tr("data-menu-new-row"),
      value: carryText,
    });
  }

  return { rows, linkedRow };
}
