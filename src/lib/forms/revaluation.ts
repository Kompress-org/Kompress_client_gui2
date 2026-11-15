export type Revaluation = {
  rule: {
    account: string;
    currency: string;
    adjustment_account: string;
    gain_account: string;
    loss_account: string;
  };
  quantity: string;
  book_currency: string;
  previous_book_value: string;
  closing_value: string;
  difference: string;
  basis_date: string;
  rate_date: string;
  rate_source: string;
  rate_evidence: { module_id: string; evidence: unknown } | null;
};

export function revaluationEntries(value: Revaluation): { debit: string; credit: string; amount: string } | null {
  if (!/^-?\d+(\.\d+)?$/.test(value.difference)) throw new Error("Invalid revaluation amount");
  if (/^-?0+(\.0+)?$/.test(value.difference)) return null;
  const loss = value.difference.startsWith("-");
  return {
    debit: loss ? value.rule.loss_account : value.rule.adjustment_account,
    credit: loss ? value.rule.adjustment_account : value.rule.gain_account,
    amount: loss ? value.difference.slice(1) : value.difference,
  };
}

export const revaluationChoices: Record<string, { value: string; labelKey: string }[]> = {
  account_revaluation_mode: [
    { value: "", labelKey: "accounting-fx-mode-unconfigured" },
    { value: "manual", labelKey: "accounting-fx-mode-manual" },
    { value: "automatic", labelKey: "accounting-fx-mode-automatic" },
    { value: "not_applicable", labelKey: "accounting-fx-mode-not-applicable" },
  ],
  account_revaluation_policy: [
    { value: "", labelKey: "accounting-fx-policy-none" },
    { value: "official", labelKey: "accounting-fx-policy-official" },
    { value: "saved_custom", labelKey: "accounting-fx-policy-custom" },
  ],
  account_revaluation_period: [
    { value: "", labelKey: "accounting-fx-period-year" },
    { value: "year", labelKey: "accounting-fx-period-year" },
    { value: "period", labelKey: "accounting-fx-period-all" },
  ],
};

/**
 * Help text key for the active field of a record form, ported from the TUI
 * revaluation help. `mode` is the current value of the rule's `mode` field.
 */
export function fxHelpKey(table: string, field: { dataKey: string; dataType: string } | undefined, mode: string): string | null {
  if (!field) return null;
  if (field.dataType === "account_currency") return "forms-fx-currency-help";
  if (table !== "fx_rules") return null;
  switch (field.dataKey) {
    case "account": return "forms-fx-account-help";
    case "adjustment_account": return "forms-fx-adjustment-help";
    case "gain_account":
    case "loss_account": return "forms-fx-destination-help";
    case "reason": return "forms-fx-reason-help";
    case "policy": return "forms-fx-policy-help";
    case "rate_source": return "forms-fx-source-help";
    case "period": return "forms-fx-period-help";
    default:
      switch (mode) {
        case "manual": return "forms-fx-manual-help";
        case "automatic": return "forms-fx-automatic-help";
        case "not_applicable": return "forms-fx-not-applicable-help";
        default: return "forms-fx-unconfigured-help";
      }
  }
}
