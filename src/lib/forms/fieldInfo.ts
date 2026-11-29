import type { ColumnCarryRule, ColumnInfo, ColumnOriginKind, ColumnValidationRules, ScriptInputKind } from "@/api/tauri";
import { translate as tr } from "@/i18n";
import { CompanionRole } from "../currencyConversion";
import { LinkMode } from "../linkMode.ts";
import { aggregateOperationLabel, LedgerEffectOperation } from "../protocolEnums.ts";
import { carryFieldsFor, type EffectiveCarryRules } from "./carryMappings.ts";
import type { ResolvedLink } from "./linkVersions.ts";
import { isOverridableScript, scriptDependsOnField, type FormScriptDependency, type FormTableScript } from "./scripts";
import type { FieldDefinition } from "./state";
import type { FieldValidation } from "./validation";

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

const FX_ROLES: ReadonlySet<CompanionRole> = new Set([
  CompanionRole.Converted, CompanionRole.Conversion, CompanionRole.RateMode, CompanionRole.RateDate, CompanionRole.Rate,
]);

function isFxDataType(dataType: string): boolean {
  const type = dataType.toLowerCase();
  return type.startsWith("account_revaluation_") || type === "account_currency" || type === "exchange_rate_mode";
}

/** A link's extra row display column, shown read-only next to the link it belongs to. */
function linkDisplaySource(field: FieldDefinition): { linkColumn: string; sourceTable: string; sourceColumn: string } | null {
  const match = /^__link_display_(.+)_\d+$/.exec(field.dataKey);
  if (!match) return null;
  const dot = field.originalDisplayName.indexOf(".");
  return {
    linkColumn: match[1]!,
    sourceTable: dot < 0 ? "" : field.originalDisplayName.slice(0, dot),
    sourceColumn: dot < 0 ? field.originalDisplayName : field.originalDisplayName.slice(dot + 1),
  };
}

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

/**
 * The column's description from `komp_app::field_info`, unless the page made
 * the field read-only on its own (the grid protects some columns), which the
 * description cannot know.
 */
function columnInfoOf(field: FieldDefinition): ColumnInfo | undefined {
  const info = field.columnInfo;
  if (!info || (field.isComputed && info.origin === "plain")) return undefined;
  return info;
}

function linkModeOf(mode: ColumnInfo["link_mode"]): LinkMode | undefined {
  return mode === "copied" ? LinkMode.Copied : mode === "lookup" ? LinkMode.Lookup : undefined;
}

export function classifyFieldOrigin(field: FieldDefinition): FieldOriginKind {
  const info = columnInfoOf(field);
  if (info) return ORIGIN_KINDS[info.origin];
  if (field.childReference) return "child-reference";
  if (field.linkedValue || linkDisplaySource(field)) return "linked-value";
  if (field.isLink) return field.linkMode === LinkMode.Copied ? "link-copied" : "link-lookup";
  if (field.script) return isOverridableScript(field.script) ? "script-overridable" : "script-strict";
  if (field.overridableScript) return "script-overridable";
  if (field.quantityLedger || (field.booleanLedger ?? 0) > 0 || field.isComputed && field.generatedFrom === "accounting") return "ledger";
  if (field.fixedCurrency || field.sourceCurrency || field.sourcedCurrency
    || field.isComputed && (FX_ROLES.has(field.generatedRole ?? CompanionRole.Unspecified) || isFxDataType(field.dataType))) return "fx";
  if (field.isComputed) return "readonly";
  return "plain";
}

function sourcePath(table: string | null | undefined, column: string): string {
  return table ? `${table}.${column}` : column;
}

/** The table a link column points at. */
function linkTable(field: FieldDefinition): string {
  const info = columnInfoOf(field);
  return (info ? info.link_target : field.linkTargetTable) ?? "";
}

type ScriptSummary = { script: string; clientEvaluable: boolean; description: string; formulaPreview: string; inputs: string[] };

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

function scriptDependencyName(dep: FormScriptDependency): string {
  switch (dep.kind.kind) {
    case "columnAccess":
      return dep.linkColumn ? `${dep.targetTable}.${dep.kind.column}` : dep.kind.column;
    case "relatedAggregate":
      return dep.kind.column ? `${dep.kind.viaTable}.${dep.kind.column}` : dep.kind.viaTable;
    case "quantityEffect":
      return `${dep.targetTable}.${dep.kind.column}`;
  }
}

/** A script on one line only when it fits uncut; a cut-off raw script reads worse than nothing. */
function uncutFormulaPreview(script: string): string {
  const line = script.replace(/\s+/g, " ").trim();
  return line.length <= FORMULA_PREVIEW_LENGTH ? line : "";
}

/** The script calculating a column, as the tags and summaries show it. */
function scriptOf(field: FieldDefinition): ScriptSummary | undefined {
  const info = columnInfoOf(field);
  if (info) {
    const script = info.script;
    return script
      ? {
        script: script.script, clientEvaluable: script.client_evaluable, description: script.description,
        formulaPreview: script.formula_preview, inputs: script.inputs.map(scriptInputName),
      }
      : undefined;
  }
  const script = field.script;
  return script
    ? {
      script: script.script, clientEvaluable: script.clientEvaluable, description: script.description,
      formulaPreview: uncutFormulaPreview(script.displayEquation || script.script), inputs: script.dependencies.map(scriptDependencyName),
    }
    : undefined;
}

const SUMMARY_INPUTS_SHOWN = 4;

/**
 * What the one-line summary says about a column's script: the readable
 * formula (the stored display equation when it fits on one line), else the
 * author's description, else the columns it reads. Never raw script cut short.
 */
function scriptSummaryText(script: ScriptSummary | undefined): Pick<FieldSummaryInfo, "descriptionText" | "formulaPreview"> {
  if (!script) return {};
  if (script.formulaPreview) return { formulaPreview: script.formulaPreview };
  const description = script.description.replace(/\s+/g, " ").trim();
  if (description) return { descriptionText: description };
  const inputs = [...new Set(script.inputs)];
  if (inputs.length === 0) return {};
  const shown = inputs.slice(0, SUMMARY_INPUTS_SHOWN).join(", ");
  return { descriptionText: tr("field-summary-uses", { inputs: inputs.length > SUMMARY_INPUTS_SHOWN ? `${shown}, …` : shown }) };
}

/**
 * The compact tag shown next to a column name on the record form and grid, or
 * `null` for an ordinary editable column. An overridden overridable script has
 * no tag: the form shows its own Overridden/Reset controls instead.
 */
export function fieldTagInfo(field: FieldDefinition, opts: { overridden?: boolean; stale?: boolean } = {}): FieldTagInfo | null {
  const kind = classifyFieldOrigin(field);
  const tag = (label: string, title: string, tone: FieldTagTone = "muted"): FieldTagInfo => ({ kind, label, title, tone });
  switch (kind) {
    case "plain":
      return null;
    case "link-lookup":
      return tag(tr("field-tag-lookup"), tr("field-tag-lookup-title", { table: linkTable(field) }));
    case "link-copied":
      return opts.stale
        ? tag(tr("field-tag-copied"), tr("field-tag-copied-stale-title", { table: linkTable(field) }), "warning")
        : tag(tr("field-tag-copied"), tr("field-tag-copied-title", { table: linkTable(field) }));
    case "linked-value": {
      const linked = linkedFieldSource(field);
      const linkColumn = linked?.linkColumn ?? "";
      const source = linked?.source ?? "";
      const titleKey = linked?.mode === LinkMode.Copied ? "field-tag-from-copied-title"
        : linked?.mode === LinkMode.Lookup ? "field-tag-from-lookup-title" : "field-tag-from-title";
      return tag(tr("field-tag-from", { link: linkColumn }), tr(titleKey, { link: linkColumn, source }));
    }
    case "script-strict": {
      const script = scriptOf(field);
      return tag(tr("field-tag-formula"), tr(script?.clientEvaluable === false ? "field-tag-formula-server-title" : "field-tag-formula-title", { script: script?.script ?? "" }));
    }
    case "script-overridable":
      return opts.overridden ? null : tag(tr("field-tag-auto-editable"), tr("field-tag-auto-editable-title", { script: scriptOf(field)?.script ?? "" }));
    case "child-reference":
      return tag(tr("field-tag-children"), tr("field-tag-children-title", { table: childReferenceOf(field)?.table ?? "" }));
    case "ledger":
      return tag(tr("field-tag-ledger"), tr("field-tag-ledger-title"));
    case "fx":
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
  validation?: FieldValidation | null;
  filterLocked?: boolean;
};

const FORMULA_PREVIEW_LENGTH = 64;

/** A script on one line; a long one is cut at a word boundary near the limit. */
export function formulaPreview(script: string): string {
  const line = script.replace(/\s+/g, " ").trim();
  if (line.length <= FORMULA_PREVIEW_LENGTH) return line;
  const cut = line.slice(0, FORMULA_PREVIEW_LENGTH - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > (FORMULA_PREVIEW_LENGTH - 1) * 0.75 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function isValidated(rules: ColumnValidationRules): boolean {
  return rules.min_length !== null || rules.max_length !== null || rules.has_pattern
    || rules.allowed_values.length > 0 || rules.mask_pattern !== null || rules.external_validation;
}

function validationNote(field: FieldDefinition, validation: FieldValidation | null | undefined): string | undefined {
  const info = columnInfoOf(field);
  const required = info ? !!info.validation?.required : !!validation?.required;
  const rules = info
    ? !!info.validation && isValidated(info.validation)
    : !!(validation && (validation.limits || validation.pattern || validation.allowed_values || validation.mask || validation.external_validation_enabled));
  if (required && rules) return tr("field-summary-required-validated");
  if (required) return tr("field-summary-required");
  return rules ? tr("field-summary-validated") : undefined;
}

/** Whether the column's validation locks it. */
function validationLocked(field: FieldDefinition, validation: FieldValidation | null | undefined): boolean {
  return !!validation?.locked || !!columnInfoOf(field)?.validation?.locked;
}

export function fieldSummaryInfo(field: FieldDefinition, opts: FieldSummaryOptions = {}): FieldSummaryInfo {
  const kind = classifyFieldOrigin(field);
  const type = field.fieldType || field.dataType;
  const locked = !!opts.filterLocked || validationLocked(field, opts.validation);
  const warning = (note: string): Partial<FieldSummaryInfo> => ({ note, noteTone: "warning" });
  const muted = (note: string | undefined): Partial<FieldSummaryInfo> =>
    locked ? { note: tr("field-summary-locked"), noteTone: "muted" } : note ? { note, noteTone: "muted" } : {};
  const newer = opts.hasNewerLink ? warning(tr("field-summary-newer-version")) : null;
  const script = scriptOf(field);
  const formula = scriptSummaryText(script);
  const summary = (kindText: string, rest: Partial<FieldSummaryInfo> = {}): FieldSummaryInfo => ({ kind, kindText, ...rest });
  switch (kind) {
    case "plain":
      return summary(type, muted(validationNote(field, opts.validation)));
    case "link-lookup":
      return summary(tr("field-summary-lookup", { table: linkTable(field) }), muted(tr("field-summary-lookup-note")));
    case "link-copied": {
      const version = opts.resolvedLink?.saved?.version;
      const table = linkTable(field);
      const kindText = version !== undefined && version !== null && String(version) !== ""
        ? tr("field-summary-copied-version", { table, version: String(version) })
        : tr("field-summary-copied", { table });
      return summary(kindText, newer ?? muted(tr("field-summary-copied-note")));
    }
    case "linked-value": {
      const linked = linkedFieldSource(field);
      const link = linked?.linkColumn ?? "";
      const source = linked?.source ?? "";
      const key = linked?.mode === LinkMode.Copied ? "field-summary-from-copied"
        : linked?.mode === LinkMode.Lookup ? "field-summary-from-lookup" : "field-summary-from";
      return summary(tr(key, { link, source }), { typeText: type, ...(newer ?? muted(undefined)) });
    }
    case "script-strict":
      return summary(tr(script?.clientEvaluable === false ? "field-summary-formula-server" : "field-summary-formula-locked"), { typeText: type, ...formula, ...muted(undefined) });
    case "script-overridable": {
      const expected = opts.override?.expected;
      return summary(tr("field-summary-auto-editable"), {
        typeText: type,
        ...formula,
        ...(expected !== undefined ? warning(tr("field-summary-overridden", { expected })) : muted(undefined)),
      });
    }
    case "child-reference":
      return summary(tr("field-summary-children", { table: childReferenceOf(field)?.table ?? "" }));
    case "ledger":
      return summary(tr("field-summary-ledger"), { typeText: type });
    case "fx":
      return summary(tr("field-summary-fx"), { typeText: type, ...muted(undefined) });
    case "readonly":
      return summary(tr("field-summary-readonly"), { typeText: type });
  }
}

/** The group a column falls in on the Columns menu's filter. */
export type FieldFilterCategory = "editable" | "links" | "formulas" | "system";

export function fieldFilterCategory(field: FieldDefinition): FieldFilterCategory {
  const info = columnInfoOf(field);
  if (info) return info.filter_category;
  switch (classifyFieldOrigin(field)) {
    case "plain":
      return "editable";
    case "link-lookup":
    case "link-copied":
    case "linked-value":
      return "links";
    case "script-strict":
    case "script-overridable":
      return "formulas";
    case "child-reference":
    case "ledger":
    case "fx":
    case "readonly":
      return "system";
  }
}

/** The link a read-only linked column reads through, and the column it shows. */
export function linkedFieldSource(field: FieldDefinition): { linkColumn: string; source: string; mode?: LinkMode } | null {
  const info = columnInfoOf(field);
  if (info) {
    const value = info.linked_value;
    if (!value) return null;
    const mode = linkModeOf(value.mode);
    return { linkColumn: value.link_column, source: sourcePath(value.source_table, value.source_column), ...(mode === undefined ? {} : { mode }) };
  }
  const linked = field.linkedValue;
  if (linked) return { linkColumn: linked.linkColumn, source: sourcePath(linked.sourceTable, linked.sourceColumn), mode: linked.mode };
  const display = linkDisplaySource(field);
  return display ? { linkColumn: display.linkColumn, source: sourcePath(display.sourceTable, display.sourceColumn) } : null;
}

/** The child table a child-reference column counts. */
function childReferenceOf(field: FieldDefinition): { table: string; column: string } | undefined {
  const info = columnInfoOf(field);
  if (info) return info.child_reference ? { table: info.child_reference.table, column: info.child_reference.link_column } : undefined;
  return field.childReference;
}

/** Whether the user may change a column's value, before any lock. */
export type FieldEditabilityKind = "editable" | "auto-editable" | "read-only" | "locked";

/** What the inspector card shows about a column beyond its tag. */
export type FieldDetails = {
  editability: FieldEditabilityKind;
  /** `readableFormula` is the script as readable math, when komp_app could write one. */
  script?: { script: string; readableFormula?: string; description: string; clientEvaluable: boolean; overridable: boolean };
  link?: { table: string; mode: LinkMode };
  childReferencePath?: string;
  booleanLedger?: "ANY" | "ALL";
  fixedCurrency?: string;
  conversionInputs: string[];
  unique: boolean;
  rounded: boolean;
};

export function fieldDetails(field: FieldDefinition): FieldDetails {
  const kind = classifyFieldOrigin(field);
  const child = childReferenceOf(field);
  const childReferencePath = child ? (child.column ? `${child.table}.${child.column}` : child.table) : undefined;
  const info = columnInfoOf(field);
  if (info) {
    const mode = linkModeOf(info.link_mode);
    return {
      editability: info.editability === "auto_editable" ? "auto-editable" : info.editability === "read_only" ? "read-only" : info.editability,
      ...(info.script ? { script: {
        script: info.script.script,
        ...(info.script.readable_formula ? { readableFormula: info.script.readable_formula } : {}),
        description: info.script.description,
        clientEvaluable: info.script.client_evaluable, overridable: info.script.overridable,
      } } : {}),
      ...(info.link_target && mode !== undefined ? { link: { table: info.link_target, mode } } : {}),
      ...(childReferencePath ? { childReferencePath } : {}),
      ...(info.boolean_ledger ? { booleanLedger: info.boolean_ledger === "any" ? "ANY" as const : "ALL" as const } : {}),
      ...(info.fixed_currency ? { fixedCurrency: info.fixed_currency } : field.fixedCurrency ? { fixedCurrency: field.fixedCurrency } : {}),
      conversionInputs: info.conversion_inputs,
      unique: info.unique,
      rounded: info.rounded,
    };
  }
  const script = field.script;
  return {
    editability: kind === "plain" || kind === "link-lookup" || kind === "link-copied" ? "editable"
      : kind === "script-overridable" ? "auto-editable" : "read-only",
    ...(script ? { script: {
      script: script.script,
      ...(script.displayEquation ? { readableFormula: script.displayEquation } : {}),
      description: script.description,
      clientEvaluable: script.clientEvaluable, overridable: isOverridableScript(script),
    } } : {}),
    ...(field.isLink ? { link: { table: field.linkTargetTable ?? "", mode: field.linkMode === LinkMode.Copied ? LinkMode.Copied : LinkMode.Lookup } } : {}),
    ...(childReferencePath ? { childReferencePath } : {}),
    ...(field.booleanLedger === 1 ? { booleanLedger: "ANY" as const } : field.booleanLedger === 2 ? { booleanLedger: "ALL" as const } : {}),
    ...(field.fixedCurrency ? { fixedCurrency: field.fixedCurrency } : {}),
    conversionInputs: field.conversionInputs ?? [],
    unique: !!field.unique,
    rounded: !!field.rounded,
  };
}

/** One value a column's script reads, with what it holds on the current row when known. */
export type ScriptInputEntry = {
  label: string;
  source: string;
  value?: string;
  modified?: boolean;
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
    case "this_row":
      return { label: input.column, source: tr("field-inspector-this-row"), value: valuesByKey?.[input.column], modified: modifiedKeys?.has(input.column) };
    case "linked_column":
      return {
        label: `${input.link_column} → ${input.target_table}.${input.column}`,
        source: input.target_table,
        value: linkDisplayByKey?.[input.link_column] || valuesByKey?.[input.link_column],
        modified: modifiedKeys?.has(input.link_column),
      };
    case "related_aggregate":
      return { label: `${input.operation}(${input.via_table}${input.column ? `.${input.column}` : ""})`, source: input.via_table };
    case "quantity_effect":
      return { label: `${LEDGER_OPERATION_NAMES[input.operation]}(${input.target_table}.${input.column})`, source: input.target_table };
  }
}

function ledgerOperationName(operation: LedgerEffectOperation): string {
  switch (operation) {
    case LedgerEffectOperation.Add: return "add";
    case LedgerEffectOperation.Subtract: return "subtract";
    case LedgerEffectOperation.Boolean: return "boolean";
  }
}

export function scriptInputEntries(field: FieldDefinition, context: ScriptInputContext = {}): ScriptInputEntry[] {
  const info = columnInfoOf(field);
  if (info) return (info.script?.inputs ?? []).map((input) => scriptInputEntry(input, context));
  const { valuesByKey, linkDisplayByKey, modifiedKeys } = context;
  return (field.script?.dependencies ?? []).map((dep): ScriptInputEntry => {
    switch (dep.kind.kind) {
      case "columnAccess": {
        const column = dep.kind.column;
        if (!dep.linkColumn) {
          return { label: column, source: tr("field-inspector-this-row"), value: valuesByKey?.[column], modified: modifiedKeys?.has(column) };
        }
        return {
          label: `${dep.linkColumn} → ${dep.targetTable}.${column}`,
          source: dep.targetTable,
          value: linkDisplayByKey?.[dep.linkColumn] || valuesByKey?.[dep.linkColumn],
          modified: modifiedKeys?.has(dep.linkColumn),
        };
      }
      case "relatedAggregate": {
        const { operation, viaTable, column } = dep.kind;
        return { label: `${aggregateOperationLabel(operation)}(${viaTable}${column ? `.${column}` : ""})`, source: viaTable };
      }
      case "quantityEffect":
        return { label: `${ledgerOperationName(dep.kind.operation)}(${dep.targetTable}.${dep.kind.column})`, source: dep.targetTable };
    }
  });
}

/** Columns whose scripts on this table read the field, so they change when it does. */
export function downstreamScriptTargets(field: FieldDefinition, tableName: string, scripts: FormTableScript[]): string[] {
  const info = columnInfoOf(field);
  if (info) return info.used_by;
  const fieldKey = field.dataKey;
  const targets = scripts
    .filter((script) => script.targetColumn !== fieldKey && scriptDependsOnField(script, tableName, fieldKey))
    .map((script) => script.targetColumn);
  return [...new Set(targets)];
}

/** Columns that a link fills in from the row it points to. */
export function coupledLinkedColumns(link: FieldDefinition, fields: FieldDefinition[]): Array<{ dataKey: string; name: string }> {
  const info = columnInfoOf(link);
  if (info) {
    return info.coupled_linked_columns.map((dataKey) => ({
      dataKey, name: fields.find((field) => field.dataKey === dataKey)?.originalDisplayName ?? dataKey,
    }));
  }
  return fields.filter((field) => field.linkedValue?.linkColumn === link.dataKey)
    .map((field) => ({ dataKey: field.dataKey, name: field.originalDisplayName }));
}

const ALLOWED_VALUES_SHOWN = 6;

function allowedValuesLine(allowed: string[]): string[] {
  if (allowed.length === 0) return [];
  const shown = allowed.slice(0, ALLOWED_VALUES_SHOWN).join(", ");
  return [allowed.length > ALLOWED_VALUES_SHOWN
    ? tr("field-rule-allowed-more", { values: shown, count: allowed.length - ALLOWED_VALUES_SHOWN })
    : tr("field-rule-allowed", { values: shown })];
}

function columnRuleLines(rules: ColumnValidationRules | null): string[] {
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

/** A column's validation rules, one plain sentence each. */
export function validationRuleLines(field: FieldDefinition, validation?: FieldValidation | null): string[] {
  const info = columnInfoOf(field);
  if (info) return columnRuleLines(info.validation);
  if (!validation) return [];
  const lines: string[] = [];
  if (validation.required) lines.push(tr("field-rule-required"));
  if ((validation.required_by?.length ?? 0) > 0) lines.push(tr("field-rule-required-by", { columns: validation.required_by!.join(", ") }));
  const limits = validation.limits;
  if (limits && limits.min > 0 && limits.max > 0) lines.push(tr("field-rule-length-between", { min: limits.min, max: limits.max }));
  else if (limits && limits.max > 0) lines.push(tr("field-rule-length-max", { max: limits.max }));
  else if (limits && limits.min > 0) lines.push(tr("field-rule-length-min", { min: limits.min }));
  const pattern = validation.pattern;
  if (pattern?.description) lines.push(tr("field-rule-pattern", { description: pattern.description }));
  else if ((pattern?.rules.length ?? 0) > 0) lines.push(tr("field-rule-pattern-unnamed"));
  lines.push(...allowedValuesLine(validation.allowed_values?.values ?? []));
  if (validation.mask?.pattern) lines.push(tr("field-rule-mask", { pattern: validation.mask.pattern }));
  if (validation.external_validation_enabled) lines.push(tr("field-rule-external"));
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
 * otherwise the column's description says.
 */
export function carryRuleSummary(field: FieldDefinition, carry?: EffectiveCarryRules | null): string | null {
  const info = columnInfoOf(field);
  if (info && !carry) return info.carry ? columnCarrySummary(info.carry) : null;
  const fieldKey = field.dataKey;
  const rule = carryFieldsFor(carry?.effective, { kind: "this" })[fieldKey];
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
