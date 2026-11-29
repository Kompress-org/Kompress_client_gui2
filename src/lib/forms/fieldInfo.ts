import { translate as tr } from "@/i18n";
import { CompanionRole } from "../currencyConversion";
import { LinkMode } from "../linkMode.ts";
import type { ResolvedLink } from "./linkVersions.ts";
import { isOverridableScript } from "./scripts";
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

export function classifyFieldOrigin(field: FieldDefinition): FieldOriginKind {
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

function sourcePath(table: string | undefined, column: string): string {
  return table ? `${table}.${column}` : column;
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
      return tag(tr("field-tag-lookup"), tr("field-tag-lookup-title", { table: field.linkTargetTable ?? "" }));
    case "link-copied":
      return opts.stale
        ? tag(tr("field-tag-copied"), tr("field-tag-copied-stale-title", { table: field.linkTargetTable ?? "" }), "warning")
        : tag(tr("field-tag-copied"), tr("field-tag-copied-title", { table: field.linkTargetTable ?? "" }));
    case "linked-value": {
      const linked = field.linkedValue;
      const display = linkDisplaySource(field);
      const linkColumn = linked?.linkColumn ?? display?.linkColumn ?? "";
      const source = linked ? sourcePath(linked.sourceTable, linked.sourceColumn) : sourcePath(display?.sourceTable, display?.sourceColumn ?? "");
      const titleKey = linked?.mode === LinkMode.Copied ? "field-tag-from-copied-title"
        : linked?.mode === LinkMode.Lookup ? "field-tag-from-lookup-title" : "field-tag-from-title";
      return tag(tr("field-tag-from", { link: linkColumn }), tr(titleKey, { link: linkColumn, source }));
    }
    case "script-strict": {
      const script = field.script?.script ?? "";
      return tag(tr("field-tag-formula"), tr(field.script?.clientEvaluable === false ? "field-tag-formula-server-title" : "field-tag-formula-title", { script }));
    }
    case "script-overridable":
      return opts.overridden ? null : tag(tr("field-tag-auto-editable"), tr("field-tag-auto-editable-title", { script: field.script?.script ?? "" }));
    case "child-reference":
      return tag(tr("field-tag-children"), tr("field-tag-children-title", { table: field.childReference?.table ?? "" }));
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
  /** The column's script on one line, cut short when long. */
  formulaPreview?: string;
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

function validationNote(validation: FieldValidation | null | undefined): string | undefined {
  if (!validation) return undefined;
  const rules = !!(validation.limits || validation.pattern || validation.allowed_values || validation.mask || validation.external_validation_enabled);
  if (validation.required && rules) return tr("field-summary-required-validated");
  if (validation.required) return tr("field-summary-required");
  return rules ? tr("field-summary-validated") : undefined;
}

export function fieldSummaryInfo(field: FieldDefinition, opts: FieldSummaryOptions = {}): FieldSummaryInfo {
  const kind = classifyFieldOrigin(field);
  const type = field.fieldType || field.dataType;
  const locked = opts.filterLocked || !!opts.validation?.locked;
  const warning = (note: string): Partial<FieldSummaryInfo> => ({ note, noteTone: "warning" });
  const muted = (note: string | undefined): Partial<FieldSummaryInfo> =>
    locked ? { note: tr("field-summary-locked"), noteTone: "muted" } : note ? { note, noteTone: "muted" } : {};
  const newer = opts.hasNewerLink ? warning(tr("field-summary-newer-version")) : null;
  const script = field.script?.script;
  const formula = script ? { formulaPreview: formulaPreview(script) } : {};
  const summary = (kindText: string, rest: Partial<FieldSummaryInfo> = {}): FieldSummaryInfo => ({ kind, kindText, ...rest });
  switch (kind) {
    case "plain":
      return summary(type, muted(validationNote(opts.validation)));
    case "link-lookup":
      return summary(tr("field-summary-lookup", { table: field.linkTargetTable ?? "" }), muted(tr("field-summary-lookup-note")));
    case "link-copied": {
      const version = opts.resolvedLink?.saved?.version;
      const table = field.linkTargetTable ?? "";
      const kindText = version !== undefined && version !== null && String(version) !== ""
        ? tr("field-summary-copied-version", { table, version: String(version) })
        : tr("field-summary-copied", { table });
      return summary(kindText, newer ?? muted(tr("field-summary-copied-note")));
    }
    case "linked-value": {
      const linked = field.linkedValue;
      const display = linkDisplaySource(field);
      const link = linked?.linkColumn ?? display?.linkColumn ?? "";
      const source = linked ? sourcePath(linked.sourceTable, linked.sourceColumn) : sourcePath(display?.sourceTable, display?.sourceColumn ?? "");
      const key = linked?.mode === LinkMode.Copied ? "field-summary-from-copied"
        : linked?.mode === LinkMode.Lookup ? "field-summary-from-lookup" : "field-summary-from";
      return summary(tr(key, { link, source }), { typeText: type, ...(newer ?? muted(undefined)) });
    }
    case "script-strict":
      return summary(tr(field.script?.clientEvaluable === false ? "field-summary-formula-server" : "field-summary-formula-locked"), { typeText: type, ...formula, ...muted(undefined) });
    case "script-overridable": {
      const expected = opts.override?.expected;
      return summary(tr("field-summary-auto-editable"), {
        typeText: type,
        ...formula,
        ...(expected !== undefined ? warning(tr("field-summary-overridden", { expected })) : muted(undefined)),
      });
    }
    case "child-reference":
      return summary(tr("field-summary-children", { table: field.childReference?.table ?? "" }));
    case "ledger":
      return summary(tr("field-summary-ledger"), { typeText: type });
    case "fx":
      return summary(tr("field-summary-fx"), { typeText: type, ...muted(undefined) });
    case "readonly":
      return summary(tr("field-summary-readonly"), { typeText: type });
  }
}
