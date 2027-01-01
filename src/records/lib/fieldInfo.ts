import type { ColumnCarryRule, ColumnInfo, ColumnLedgerEffectOperation, ColumnOriginKind, ColumnValidationRules, LedgerSourceInfo, LedgerTargetInfo, ScriptInputKind, SourceScriptInfo } from "@/tables/api";
import { translate as tr } from "@/i18n";
import { formatFieldValue } from "@/shared/temporal/temporal";
import { LinkMode } from "../../tables/lib/linkMode.ts";
import { carryFieldsFor, type EffectiveCarryRules } from "../../tables/lib/carryMappings.ts";
import type { ResolvedLink } from "./linkVersions.ts";
import { isExchangeRateField } from "./computedScripts.ts";
import type { FieldDefinition } from "./state";

/** Where a record column's value comes from, in the terms a user reads on its tag. */
export type FieldOriginKind =
  | "link-lookup"
  | "link-copied"
  | "linked-value"
  | "script-strict"
  | "script-overridable"
  | "child-reference"
  | "ledger"
  | "fx"
  | "readonly"
  | "plain";

export type FieldTagTone = "muted" | "warning";

export type FieldTagInfo = {
  kind: FieldOriginKind;
  label: string;
  title: string;
  tone: FieldTagTone;
};

/** The group a column falls in on the Columns menu's filter. */
export type FieldFilterCategory = "editable" | "links" | "formulas" | "system";

const ORIGIN_KINDS: Record<ColumnOriginKind, FieldOriginKind> = {
  link_lookup: "link-lookup",
  link_copied: "link-copied",
  linked_value: "linked-value",
  script_strict: "script-strict",
  script_overridable: "script-overridable",
  child_reference: "child-reference",
  ledger: "ledger",
  fx: "fx",
  read_only: "readonly",
  plain: "plain",
};

/** A UI-only currency row synthesized by `layOutMoneyFields` with no server column. */
function isSyntheticCurrency(field: FieldDefinition): boolean {
  return !field.columnInfo && !!(field.fixedCurrency || field.sourceCurrency);
}

/** Whether the page itself (e.g. the grid) made an otherwise plain column read-only. */
function isPageReadOnly(field: FieldDefinition): boolean {
  return field.isComputed && (!field.columnInfo || field.columnInfo.origin === "plain");
}

function linkModeOf(mode: ColumnInfo["link_mode"]): LinkMode | undefined {
  return mode === "copied" ? LinkMode.Copied : mode === "lookup" ? LinkMode.Lookup : undefined;
}

function sourcePath(table: string | null | undefined, column: string): string {
  return table ? `${table}.${column}` : column;
}

export function classifyFieldOrigin(field: FieldDefinition): FieldOriginKind {
  if (isSyntheticCurrency(field) || isExchangeRateField(field)) return "fx";
  if (isPageReadOnly(field)) return "readonly";
  return field.columnInfo ? ORIGIN_KINDS[field.columnInfo.origin] : "plain";
}

export function fieldFilterCategory(field: FieldDefinition): FieldFilterCategory {
  if (isSyntheticCurrency(field) || isPageReadOnly(field)) return "system";
  return field.columnInfo?.filter_category ?? "editable";
}

function scriptInputName(input: ScriptInputKind): string {
  switch (input.kind) {
    case "this_row":
      return input.column;
    case "linked_column":
      return `${input.target_table}.${input.column}`;
    case "related_aggregate":
      return input.column ? `${input.via_table}.${input.column}` : input.via_table;
    case "quantity_effect":
      return `${input.target_table}.${input.column}`;
  }
}

const SUMMARY_INPUTS_SHOWN = 4;

/**
 * What the one-line summary says about a column's script: the one-line formula
 * preview from `kompress_app`, else the author's description, else the columns it
 * reads.
 */
function scriptSummaryText(script: ColumnInfo["script"]): Pick<FieldSummaryInfo, "descriptionText" | "formulaPreview"> {
  if (!script) return {};
  if (script.formula_preview) return { formulaPreview: script.formula_preview };
  const description = script.description.replace(/\s+/g, " ").trim();
  if (description) return { descriptionText: description };
  const inputs = [...new Set(script.inputs.map(scriptInputName))];
  if (inputs.length === 0) return {};
  const shown = inputs.slice(0, SUMMARY_INPUTS_SHOWN).join(", ");
  return { descriptionText: tr("field-summary-uses", { inputs: inputs.length > SUMMARY_INPUTS_SHOWN ? `${shown}, …` : shown }) };
}

/**
 * The compact tag shown next to a column name on the record form and grid, or
 * `null` for an ordinary editable column. An overridden overridable script has
 * no tag: the form marks the override beside the value instead. A warning tone
 * says that the source changed, never that the value was set by hand.
 */
export function fieldTagInfo(field: FieldDefinition, opts: { overridden?: boolean; stale?: boolean } = {}): FieldTagInfo | null {
  const kind = classifyFieldOrigin(field);
  const info = field.columnInfo;
  const tag = (label: string, title: string, tone: FieldTagTone = "muted"): FieldTagInfo => ({ kind, label, title, tone });
  switch (kind) {
    case "plain":
      return null;
    case "link-lookup":
      return tag(tr("field-tag-lookup"), tr("field-tag-lookup-title", { table: info?.link_target ?? "" }));
    case "link-copied":
      return opts.stale
        ? tag(tr("field-tag-copied"), tr("field-tag-copied-stale-title", { table: info?.link_target ?? "" }), "warning")
        : tag(tr("field-tag-copied"), tr("field-tag-copied-title", { table: info?.link_target ?? "" }));
    case "linked-value": {
      const linked = linkedFieldSource(field);
      const linkColumn = linked?.linkColumn ?? "";
      const source = linked?.source ?? "";
      const titleKey = field.linkedValue?.overridable ? "field-tag-from-overridable-title"
        : linked?.mode === LinkMode.Copied ? "field-tag-from-copied-title"
        : linked?.mode === LinkMode.Lookup ? "field-tag-from-lookup-title" : "field-tag-from-title";
      return tag(tr("field-tag-from", { link: linkColumn }), tr(titleKey, { link: linkColumn, source }));
    }
    case "script-strict": {
      const script = info?.script;
      return tag(tr("field-tag-formula"), tr(script?.client_evaluable === false ? "field-tag-formula-server-title" : "field-tag-formula-title", { script: script?.script ?? "" }));
    }
    case "script-overridable":
      return opts.overridden ? null : tag(tr("field-tag-auto-editable"), tr("field-tag-auto-editable-title", { script: info?.script?.script ?? "" }));
    case "child-reference":
      return tag(tr("field-tag-children"), tr("field-tag-children-title", { table: info?.child_reference?.table ?? "" }));
    case "ledger":
      return tag(tr("field-tag-ledger"), tr("field-tag-ledger-title"));
    case "fx":
      if (isExchangeRateField(field)) return opts.overridden ? null : tag(tr("field-tag-auto-editable"), tr("builder-rate"));
      return tag(tr("field-tag-fx"), tr("field-tag-fx-title"));
    case "readonly":
      return tag(tr("field-tag-readonly"), tr("field-tag-readonly-title"));
  }
}

/** The one-line description of the active column, shown below the record form and grid. */
export type FieldSummaryInfo = {
  kind: FieldOriginKind;
  /** What this column is, such as "Lookup → partners" or "Formula (locked)". */
  kindText: string;
  /** The declared type, when `kindText` does not already say it. */
  typeText?: string;
  /** The column's script as readable math on one line, shown as code. */
  formulaPreview?: string;
  /** Plain text about the column's script instead of a formula: its description or the columns it uses. */
  descriptionText?: string;
  /** The column's state or behaviour, such as "Overridden (calculated: 9.50)" or "Locked". */
  note?: string;
  noteTone?: FieldTagTone;
};

export type FieldSummaryOptions = {
  override?: { expected?: string; actual?: string } | null;
  resolvedLink?: ResolvedLink | null;
  hasNewerLink?: boolean;
  filterLocked?: boolean;
  lockedBy?: string;
};

/** Beside a value that another record fills in. A table the person may not read is not named. */
export function lockedByText(table: string): string {
  return table ? tr("field-locked-from", { table }) : tr("field-summary-locked");
}

/** The same with where to change it. */
export function lockedByHint(table: string): string {
  return table ? tr("field-locked-from-hint", { table }) : tr("field-summary-locked");
}

function isValidated(rules: ColumnValidationRules): boolean {
  return rules.min_length !== null || rules.max_length !== null || rules.has_pattern
    || rules.allowed_values.length > 0 || rules.mask_pattern !== null || rules.external_validation;
}

function validationNote(rules: ColumnValidationRules | null | undefined): string | undefined {
  if (!rules) return undefined;
  const validated = isValidated(rules);
  if (rules.required && validated) return tr("field-summary-required-validated");
  if (rules.required) return tr("field-summary-required");
  if (rules.required_by.length > 0) return tr("field-rule-required-by", { columns: rules.required_by.join(", ") });
  return validated ? tr("field-summary-validated") : undefined;
}

export function fieldSummaryInfo(field: FieldDefinition, opts: FieldSummaryOptions = {}): FieldSummaryInfo {
  const kind = classifyFieldOrigin(field);
  const info = field.columnInfo;
  const type = field.fieldType || field.dataType;
  const locked = opts.lockedBy !== undefined ? lockedByText(opts.lockedBy)
    : opts.filterLocked || info?.validation?.locked ? tr("field-summary-locked") : "";
  const warning = (note: string): Partial<FieldSummaryInfo> => ({ note, noteTone: "warning" });
  const muted = (note: string | undefined): Partial<FieldSummaryInfo> =>
    locked ? { note: locked, noteTone: "muted" } : note ? { note, noteTone: "muted" } : {};
  const newer = opts.hasNewerLink ? warning(tr("field-summary-source-changed")) : null;
  const script = info?.script ?? null;
  const formula = scriptSummaryText(script);
  const summary = (kindText: string, rest: Partial<FieldSummaryInfo> = {}): FieldSummaryInfo => ({ kind, kindText, ...rest });
  switch (kind) {
    case "plain":
      return summary(type, muted(validationNote(info?.validation)));
    case "link-lookup":
      return summary(tr("field-summary-lookup", { table: info?.link_target ?? "" }), newer ?? muted(tr("field-summary-lookup-note")));
    case "link-copied": {
      const revision = opts.resolvedLink?.accepted?.source_revision;
      const table = info?.link_target ?? "";
      const kindText = revision
        ? tr("field-summary-copied-revision", { table, revision })
        : tr("field-summary-copied", { table });
      return summary(kindText, newer ?? muted(tr("record-accepted-values")));
    }
    case "linked-value": {
      const linked = linkedFieldSource(field);
      const link = linked?.linkColumn ?? "";
      const source = linked?.source ?? "";
      const key = linked?.mode === LinkMode.Copied ? "field-summary-from-copied"
        : linked?.mode === LinkMode.Lookup ? "field-summary-from-lookup" : "field-summary-from";
      const expected = field.linkedValue?.overridable ? opts.override?.expected : undefined;
      const overridden = expected !== undefined ? warning(tr("field-summary-copied-overridden", { expected: formatFieldValue(expected, field.dataType) })) : null;
      return summary(tr(key, { link, source }), { typeText: type, ...(newer ?? overridden ?? muted(undefined)) });
    }
    case "script-strict":
      return summary(tr(script?.client_evaluable === false ? "field-summary-formula-server" : "field-summary-formula-locked"), { typeText: type, ...formula, ...muted(undefined) });
    case "script-overridable": {
      const expected = opts.override?.expected;
      return summary(tr("field-summary-auto-editable"), {
        typeText: type,
        ...formula,
        ...(expected !== undefined ? warning(tr("field-summary-overridden", { expected: formatFieldValue(expected, field.dataType) })) : muted(undefined)),
      });
    }
    case "child-reference":
      return summary(tr("field-summary-children", { table: info?.child_reference?.table ?? "" }));
    case "ledger": {
      const ledgerPreview = ledgerSourcesSummaryText(info?.ledger_sources);
      return ledgerPreview
        ? summary(tr("field-summary-ledger"), { formulaPreview: ledgerPreview })
        : summary(tr("field-summary-ledger"), { typeText: type });
    }
    case "fx":
      if (isExchangeRateField(field)) return summary(tr("field-summary-auto-editable"), { typeText: type, ...muted(undefined) });
      return summary(tr("field-summary-fx"), { typeText: type, ...muted(undefined) });
    case "readonly":
      return summary(tr("field-summary-readonly"), { typeText: type });
  }
}

/** A formula calculating a column on a linked table. */
export type SourceFormula = {
  table: string;
  column: string;
  script: string;
  readableFormula?: string;
  description: string;
};

/** One column on another table that posts values into a ledger column. */
export type LedgerSourceEntry = {
  operation: ColumnLedgerEffectOperation;
  table: string;
  column: string;
  linkColumn: string;
  dateColumn?: string;
  sourceScript?: SourceFormula;
};

/** One ledger column on another table that this column posts values into. */
export type LedgerTargetEntry = {
  operation: ColumnLedgerEffectOperation;
  targetTable: string;
  targetColumn: string;
  linkColumn: string;
  dateColumn?: string;
};

function sourceFormulaOf(info: SourceScriptInfo | null | undefined): SourceFormula | undefined {
  if (!info) return undefined;
  return {
    table: info.table,
    column: info.column,
    script: info.script,
    ...(info.readable_formula ? { readableFormula: info.readable_formula } : {}),
    description: info.description,
  };
}

function ledgerSourceEntryOf(info: LedgerSourceInfo): LedgerSourceEntry {
  const sourceScript = sourceFormulaOf(info.source_script);
  return {
    operation: info.operation,
    table: info.table,
    column: info.column,
    linkColumn: info.link_column,
    ...(info.date_column ? { dateColumn: info.date_column } : {}),
    ...(sourceScript ? { sourceScript } : {}),
  };
}

function ledgerTargetEntryOf(info: LedgerTargetInfo): LedgerTargetEntry {
  return {
    operation: info.operation,
    targetTable: info.target_table,
    targetColumn: info.target_column,
    linkColumn: info.link_column,
    ...(info.date_column ? { dateColumn: info.date_column } : {}),
  };
}

function ledgerSourceTerm(source: Pick<LedgerSourceInfo, "operation" | "table" | "column">): string {
  const path = `${source.table}.${source.column}`;
  if (source.operation === "add") return `+ ${path}`;
  if (source.operation === "sub") return `− ${path}`;
  return path;
}

export function ledgerSourcesSummaryText(sources: readonly LedgerSourceInfo[] | undefined): string | undefined {
  if (!sources || sources.length === 0) return undefined;
  const shown = sources.slice(0, SUMMARY_INPUTS_SHOWN).map(ledgerSourceTerm).join(", ");
  return sources.length > SUMMARY_INPUTS_SHOWN ? `${shown}, …` : shown;
}

/** The link a read-only linked column reads through, and the column it shows. */
export function linkedFieldSource(field: FieldDefinition): { linkColumn: string; source: string; mode?: LinkMode; sourceScript?: SourceFormula } | null {
  const value = field.columnInfo?.linked_value;
  if (!value) return null;
  const mode = linkModeOf(value.mode);
  const sourceScript = sourceFormulaOf(value.source_script);
  return {
    linkColumn: value.link_column,
    source: sourcePath(value.source_table, value.source_column),
    ...(mode === undefined ? {} : { mode }),
    ...(sourceScript ? { sourceScript } : {}),
  };
}

/** Whether the user may change a column's value, before any lock. */
export type FieldEditabilityKind = "editable" | "auto-editable" | "read-only" | "locked";

/** What the inspector card shows about a column beyond its tag. */
export type FieldDetails = {
  editability: FieldEditabilityKind;
  /** `readableFormula` is the script as readable math, when `kompress_app` provided one. */
  script?: { script: string; readableFormula?: string; description: string; clientEvaluable: boolean; overridable: boolean };
  link?: { table: string; mode: LinkMode };
  /** Link columns: the formula calculating the target table's primary display column, when computed. */
  linkDisplayScript?: SourceFormula;
  childReferencePath?: string;
  booleanLedger?: "ANY" | "ALL";
  ledgerSources?: LedgerSourceEntry[];
  ledgerTargets?: LedgerTargetEntry[];
  fixedCurrency?: string;
  unique: boolean;
  uniqueWith?: string[][];
  rounded: boolean;
};

export function fieldDetails(field: FieldDefinition): FieldDetails {
  const info = field.columnInfo;
  if (!info) {
    return {
      editability: field.isComputed ? "read-only" : "editable",
      ...(field.fixedCurrency ? { fixedCurrency: field.fixedCurrency } : {}),
      unique: false,
      rounded: false,
    };
  }
  const mode = linkModeOf(info.link_mode);
  const linkDisplayScript = sourceFormulaOf(info.link_display_script);
  const child = info.child_reference;
  const childReferencePath = child ? (child.link_column ? `${child.table}.${child.link_column}` : child.table) : undefined;
  const editability: FieldEditabilityKind = isPageReadOnly(field)
    ? "read-only"
    : info.editability === "auto_editable" ? "auto-editable"
    : info.editability === "read_only" ? "read-only"
    : info.editability;
  const ledgerSources = (info.ledger_sources ?? []).map(ledgerSourceEntryOf);
  const ledgerTargets = (info.ledger_targets ?? []).map(ledgerTargetEntryOf);
  return {
    editability,
    ...(info.script ? { script: {
      script: info.script.script,
      ...(info.script.readable_formula ? { readableFormula: info.script.readable_formula } : {}),
      description: info.script.description,
      clientEvaluable: info.script.client_evaluable,
      overridable: info.script.overridable,
    } } : {}),
    ...(info.link_target && mode !== undefined ? { link: { table: info.link_target, mode } } : {}),
    ...(linkDisplayScript ? { linkDisplayScript } : {}),
    ...(childReferencePath ? { childReferencePath } : {}),
    ...(info.boolean_ledger ? { booleanLedger: info.boolean_ledger === "any" ? "ANY" as const : "ALL" as const } : {}),
    ...(ledgerSources.length > 0 ? { ledgerSources } : {}),
    ...(ledgerTargets.length > 0 ? { ledgerTargets } : {}),
    ...(info.fixed_currency ? { fixedCurrency: info.fixed_currency } : field.fixedCurrency ? { fixedCurrency: field.fixedCurrency } : {}),
    unique: info.unique,
    ...(info.unique_with?.length ? { uniqueWith: info.unique_with } : {}),
    rounded: info.rounded,
  };
}

/** One value a column's script reads, with what it holds on the current row when known. */
export type ScriptInputEntry = {
  label: string;
  source: string;
  /** Data key on this table, for same-row inputs that the inspector can jump to. */
  columnKey?: string;
  value?: string;
  modified?: boolean;
  /** The formula calculating this input, when the input column is itself computed. */
  sourceScript?: SourceFormula;
  /** Ledger postings feeding this input, when the input column is itself a ledger. */
  sourceLedger?: LedgerSourceEntry[];
  /** True for script-driven ledger side-effects (shown under Updates instead of Inputs). */
  isEffect?: boolean;
};

export type ScriptInputContext = {
  valuesByKey?: Record<string, string>;
  linkDisplayByKey?: Record<string, string>;
  modifiedKeys?: ReadonlySet<string>;
};

const LEDGER_OPERATION_NAMES: Record<Extract<ScriptInputKind, { kind: "quantity_effect" }>["operation"], string> = {
  add: "add",
  sub: "subtract",
  boolean: "boolean",
  enum: "enum",
};

function scriptInputEntry(input: ScriptInputKind, context: ScriptInputContext): ScriptInputEntry {
  const { valuesByKey, linkDisplayByKey, modifiedKeys } = context;
  switch (input.kind) {
    case "this_row": {
      const sourceScript = sourceFormulaOf(input.source_script);
      const sourceLedger = (input.source_ledger ?? []).map(ledgerSourceEntryOf);
      return {
        label: input.column,
        source: tr("field-inspector-this-row"),
        columnKey: input.column,
        value: valuesByKey?.[input.column],
        modified: modifiedKeys?.has(input.column),
        ...(sourceScript ? { sourceScript } : {}),
        ...(sourceLedger.length > 0 ? { sourceLedger } : {}),
      };
    }
    case "linked_column": {
      const sourceScript = sourceFormulaOf(input.source_script);
      const sourceLedger = (input.source_ledger ?? []).map(ledgerSourceEntryOf);
      return {
        label: `${input.link_column} → ${input.target_table}.${input.column}`,
        source: input.target_table,
        value: linkDisplayByKey?.[input.link_column] || valuesByKey?.[input.link_column],
        modified: modifiedKeys?.has(input.link_column),
        ...(sourceScript ? { sourceScript } : {}),
        ...(sourceLedger.length > 0 ? { sourceLedger } : {}),
      };
    }
    case "related_aggregate":
      return { label: `${input.operation}(${input.via_table}${input.column ? `.${input.column}` : ""})`, source: input.via_table };
    case "quantity_effect":
      return { label: `${LEDGER_OPERATION_NAMES[input.operation]}(${input.target_table}.${input.column})`, source: input.target_table, isEffect: true };
  }
}

export function scriptInputEntries(field: FieldDefinition, context: ScriptInputContext = {}): ScriptInputEntry[] {
  return (field.columnInfo?.script?.inputs ?? []).map((input) => scriptInputEntry(input, context));
}

/** Columns whose scripts on this table read the field, so they change when it does. */
export function downstreamScriptTargets(field: FieldDefinition): string[] {
  return field.columnInfo?.used_by ?? [];
}

/** Columns that a link fills in from the row it points to. */
export function coupledLinkedColumns(link: FieldDefinition, fields: FieldDefinition[]): Array<{ dataKey: string; name: string }> {
  return (link.columnInfo?.coupled_linked_columns ?? []).map((dataKey) => ({
    dataKey,
    name: fields.find((field) => field.dataKey === dataKey)?.originalDisplayName ?? dataKey,
  }));
}

const ALLOWED_VALUES_SHOWN = 6;

function allowedValuesLine(allowed: string[]): string[] {
  if (allowed.length === 0) return [];
  const shown = allowed.slice(0, ALLOWED_VALUES_SHOWN).join(", ");
  return [allowed.length > ALLOWED_VALUES_SHOWN
    ? tr("field-rule-allowed-more", { values: shown, count: allowed.length - ALLOWED_VALUES_SHOWN })
    : tr("field-rule-allowed", { values: shown })];
}

/** A column's validation rules, one plain sentence each. */
export function validationRuleLines(field: FieldDefinition): string[] {
  const rules = field.columnInfo?.validation;
  if (!rules) return [];
  const lines: string[] = [];
  if (rules.required) lines.push(tr("field-rule-required"));
  if (rules.required_by.length > 0) lines.push(tr("field-rule-required-by", { columns: rules.required_by.join(", ") }));
  const { min_length: min, max_length: max } = rules;
  if (min !== null && max !== null) lines.push(tr("field-rule-length-between", { min, max }));
  else if (max !== null) lines.push(tr("field-rule-length-max", { max }));
  else if (min !== null) lines.push(tr("field-rule-length-min", { min }));
  if (rules.pattern_description) lines.push(tr("field-rule-pattern", { description: rules.pattern_description }));
  else if (rules.has_pattern) lines.push(tr("field-rule-pattern-unnamed"));
  lines.push(...allowedValuesLine(rules.allowed_values));
  if (rules.mask_pattern) lines.push(tr("field-rule-mask", { pattern: rules.mask_pattern }));
  if (rules.external_validation) lines.push(tr("field-rule-external"));
  return lines;
}

function columnCarrySummary(rule: ColumnCarryRule): string {
  switch (rule.rule) {
    case "copy":
      return rule.source_column === null ? tr("field-carry-copy") : tr("field-carry-copy-from", { source: rule.source_column });
    case "increment":
      return rule.source_column === null ? tr("field-carry-increment") : tr("field-carry-increment-from", { source: rule.source_column });
    case "sticky":
      return tr("field-carry-sticky");
    case "today":
      return tr("field-carry-today");
    case "clear":
      return tr("field-carry-clear");
  }
}

/**
 * What a new row on this table puts in the column. The page's live carry rules
 * win when given, since the user may change them while the table is open;
 * otherwise `kompress_app`'s column description says.
 */
export function carryRuleSummary(field: FieldDefinition, carry?: EffectiveCarryRules | null): string | null {
  if (!carry) return field.columnInfo?.carry ? columnCarrySummary(field.columnInfo.carry) : null;
  const fieldKey = field.dataKey;
  const rule = carryFieldsFor(carry.effective, { kind: "this" })[fieldKey];
  if (!rule) return null;
  switch (rule.rule) {
    case "copy":
      return rule.source === fieldKey ? tr("field-carry-copy") : tr("field-carry-copy-from", { source: rule.source });
    case "increment":
      return rule.source === fieldKey ? tr("field-carry-increment") : tr("field-carry-increment-from", { source: rule.source });
    case "sticky":
      return tr("field-carry-sticky");
    case "today":
      return tr("field-carry-today");
    case "clear":
      return tr("field-carry-clear");
  }
}
