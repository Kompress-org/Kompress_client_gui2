import { translate as tr } from "@/i18n";
import type { AccountingPeriod } from "@/modules/accounting/lib/accounting";
import { postingDateIssue } from "@/modules/accounting/lib/accountingWorkspace";
import { catalogReferenceChoices } from "@/modules/pricing/lib/catalogReferences";
import type { PricingCatalogTable } from "@/modules/pricing/lib/pricing";
import { formatFieldValue, formatTemporal } from "@/shared/temporal/temporal";
import { allowedFieldValues } from "./fieldChoices";
import type { FieldView } from "./recordEditorHelpers";
import { accountNumberProblem, dataFactsFor, diagnosticsFor, semanticKindFor } from "./semantics";
import type { FieldDefinition } from "./state";
import { getValidationWarning, validateFieldValue, type FieldValidation } from "./validation";

type FieldState = Pick<FieldView, "modified" | "filterLocked" | "lockedBy" | "isComputedScript">;

type PresentationOptions = {
  fieldValidations: readonly (FieldValidation | null)[];
  timezone: string;
  phoneCountry: string;
  accountingPeriod?: AccountingPeriod;
  accountingDateColumn?: string;
  pricingTables?: readonly PricingCatalogTable[];
  currencyCodes: readonly string[];
};

/** A stored value as the user reads it, empty when there is none. */
export function fieldDisplayValue(def: FieldDefinition, value: string, pricingTables: readonly PricingCatalogTable[] = []): string {
  if (def.catalogReference && value) {
    return catalogReferenceChoices(pricingTables, def.catalogReference).find((choice) => choice.value === value)?.label ?? tr("pricing-selection-unavailable");
  }
  return def.enumLabels?.[value] ?? formatFieldValue(value, def.dataType);
}

/** One result per field in this editor. Recreate when display settings or validation results change. */
export function createFieldPresenter(options: PresentationOptions) {
  const { fieldValidations, timezone, phoneCountry, accountingPeriod, accountingDateColumn, pricingTables, currencyCodes } = options;
  const previous = new WeakMap<FieldDefinition, { rawLink?: string; view: FieldView }>();

  return (def: FieldDefinition, index: number, value: string, rawLink: string | undefined, state: FieldState): FieldView => {
    const cached = previous.get(def);
    const last = cached?.view;
    if (last && last.index === index && last.value === value && cached?.rawLink === rawLink
      && last.modified === state.modified && last.filterLocked === state.filterLocked && last.lockedBy === state.lockedBy && last.isComputedScript === state.isComputedScript) {
      return last;
    }

    const validation = fieldValidations[index];
    let diagnostic = "";
    let diagnosticLevel: FieldView["diagnosticLevel"] = "";
    if (validation) {
      const error = validateFieldValue(def, value, validation);
      const warning = error ? null : getValidationWarning(def, value, validation);
      diagnostic = error || warning || "";
      diagnosticLevel = error ? "error" : warning ? "warning" : "";
    }
    if (accountingPeriod && def.dataKey === accountingDateColumn && postingDateIssue(value, accountingPeriod)) {
      diagnostic = tr("accounting-posting-date-required", { start: formatTemporal(accountingPeriod.period_start), end: formatTemporal(accountingPeriod.period_end) });
      diagnosticLevel = "error";
    }
    const kind = semanticKindFor(def.dataType);
    const primary = !diagnostic && diagnosticsFor(kind, value)[0];
    if (primary) {
      diagnostic = primary.message;
      diagnosticLevel = primary.level;
    }
    const accountProblem = !diagnostic && def.isAccountNumber && accountNumberProblem(value);
    if (accountProblem) {
      diagnostic = accountProblem;
      diagnosticLevel = "error";
    }
    const semanticFacts = dataFactsFor(kind, value, { timezone, phoneCountry });
    const view: FieldView = {
      index, def, value, diagnostic, diagnosticLevel,
      modified: state.modified, filterLocked: state.filterLocked, lockedBy: state.lockedBy, isComputedScript: state.isComputedScript,
      facts: diagnostic ? semanticFacts.filter(([label]) => label === tr("ui-corrected-value")) : semanticFacts,
      displayValue: fieldDisplayValue(def, value, pricingTables) || "—",
      isBoolean: def.dataType.toLowerCase().includes("bool"),
      linkDisplay: rawLink?.split(" · ").map((part, i) => formatFieldValue(part, def.linkDisplayTypes?.[i] ?? "text")).join(" · "),
      choices: allowedFieldValues(validation)?.filter(v => !def.reservedOptions?.includes(v)) ?? (def.companySource ? ["", ...def.companySource.options.map((option) => option.value)] : def.currencyChoice ? ["", ...currencyCodes] : null),
    };
    // These facts can depend on browser defaults outside the configured preferences.
    if ((kind !== "jiff-instant" || timezone) && (kind !== "phone" || phoneCountry)) {
      previous.set(def, { rawLink, view });
    }
    return view;
  };
}
