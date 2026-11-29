import { translate as tr } from "@/i18n";
import { CompanionRole } from "../currencyConversion";
import { LinkMode } from "../linkMode.ts";
import { isOverridableScript } from "./scripts";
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
