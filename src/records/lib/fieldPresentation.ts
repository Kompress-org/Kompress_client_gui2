import { translate as tr } from "@/i18n";
import type { AccountingPeriod } from "@/modules/accounting/lib/accounting";
import { postingDateIssue } from "@/modules/accounting/lib/accountingWorkspace";
import { rateModeLabelKey, rateModeValues } from "@/modules/exchange_rates/currencyConversion";
import { catalogReferenceChoices } from "@/modules/pricing/lib/catalogReferences";
import type { PricingCatalogTable } from "@/modules/pricing/lib/pricing";
import { formatFieldValue, formatTemporal } from "@/shared/temporal/temporal";
import { allowedFieldValues } from "./fieldChoices";
import type { FieldView } from "./recordEditorHelpers";
import { dataFactsFor, diagnosticsFor, semanticKindFor } from "./semantics";
import type { FieldDefinition } from "./state";
import { getValidationWarning, validateFieldValue, type FieldValidation } from "./validation";

type FieldState = Pick<FieldView, "modified" | "filterLocked" | "isComputedScript">;

type PresentationOptions = {
  fieldValidations: readonly (FieldValidation | null)[];
  timezone: string;
  phoneCountry: string;
  accountingPeriod?: AccountingPeriod;
  accountingDateColumn?: string;
  pricingTables?: readonly PricingCatalogTable[];
  currencyCodes: readonly string[];
  appliedDates?: Record<string, string>;
};

/** One result per field in this editor. Recreate when display settings or validation results change. */
export function createFieldPresenter(options: PresentationOptions) {
  const { fieldValidations, timezone, phoneCountry, accountingPeriod, accountingDateColumn, pricingTables, currencyCodes } = options;
  const previous = new WeakMap<FieldDefinition, { rawLink?: string; view: FieldView }>();

  return (def: FieldDefinition, index: number, value: string, rawLink: string | undefined, state: FieldState, laterDate = false): FieldView => {
    const cached = previous.get(def);
    const last = cached?.view;
    if (last && last.laterDate === laterDate && last.index === index && last.value === value && cached?.rawLink === rawLink
      && last.modified === state.modified && last.filterLocked === state.filterLocked && last.isComputedScript === state.isComputedScript) {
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
    if (!diagnostic && laterDate) {
      diagnostic = tr("fx-later-date");
      diagnosticLevel = "warning";
    }
    const appliedDate = options.appliedDates?.[def.dataKey];
    const appliedRate = appliedDate ? tr("fx-rate-from", { date: formatTemporal(appliedDate) }) : undefined;
    const semanticFacts = dataFactsFor(kind, value, { timezone, phoneCountry });
    const view: FieldView = {
      index, def, value, diagnostic, diagnosticLevel, laterDate, appliedRate,
      modified: state.modified, filterLocked: state.filterLocked, isComputedScript: state.isComputedScript,
      facts: diagnostic ? semanticFacts.filter(([label]) => label === tr("ui-corrected-value")) : semanticFacts,
      displayValue: appliedRate ? (def.exchangeRate ? appliedRate : `${formatFieldValue(value, def.dataType)} · ${appliedRate}`)
        : def.dataType === "exchange_rate_mode" && value ? tr(rateModeLabelKey(value)) : def.catalogReference && value
        ? catalogReferenceChoices(pricingTables ?? [], def.catalogReference).find((choice) => choice.value === value)?.label ?? tr("pricing-selection-unavailable")
        : formatFieldValue(value, def.dataType) || "—",
      isBoolean: def.dataType.toLowerCase().includes("bool"),
      linkDisplay: rawLink?.split(" · ").map((part, i) => formatFieldValue(part, def.linkDisplayTypes?.[i] ?? "text")).join(" · "),
      choices: def.dataType === "exchange_rate_mode" ? [...rateModeValues] : allowedFieldValues(validation) ?? (def.companySource ? ["", ...def.companySource.options.map((option) => option.value)] : def.currencyChoice ? ["", ...currencyCodes] : null),
    };
    // These facts can depend on browser defaults outside the configured preferences.
    if ((kind !== "jiff-instant" || timezone) && (kind !== "phone" || phoneCountry)) {
      previous.set(def, { rawLink, view });
    }
    return view;
  };
}
