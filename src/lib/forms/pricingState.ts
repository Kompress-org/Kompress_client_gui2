import { ManualPricePolicy, MissingPricePolicy, PricingChoiceKind, PricingFieldRole, PricingOutcome,
  type PricingBinding, type PricingChoice, type PricePreview } from "../pricing.ts";

export type PricingRow = Record<string, unknown>;
export type SelectedPrice = { inputKey: string; amount: string; choice: PricingChoice };
export type PricingDraft = { selected: Record<string, SelectedPrice>; reasons: Record<string, string> };
export type PricingReview = { signature: string; choices: PricingChoice[]; draft: PricingDraft };

export function pricingReviewSignature(bindings: PricingBinding[], row: PricingRow, revision: string): string {
  return JSON.stringify([revision, bindings.map((binding) => [pricingInputKey(binding, row), String(row[priceColumn(binding)] ?? "")])]);
}

export function gridPricingChoices(bindings: PricingBinding[], row: PricingRow, baseline: PricingRow, existing: boolean,
  revision: string, review?: PricingReview): PricingChoice[] | null {
  if (!bindings.length) return null;
  if (review) {
    if (review.signature !== pricingReviewSignature(bindings, row, revision)) throw new Error("pricing-grid-review-required");
    return review.choices;
  }
  for (const binding of bindings) {
    const column = priceColumn(binding);
    const amount = String(row[column] ?? "");
    if (!amount && !baseline[column]) continue;
    if (!existing || amount !== String(baseline[column] ?? "") || pricingInputKey(binding, row) !== pricingInputKey(binding, baseline)) {
      throw new Error("pricing-grid-review-required");
    }
  }
  return [];
}

export function priceColumn(binding: PricingBinding): string {
  const field = binding.fields.find((field) => field.role === PricingFieldRole.Price);
  if (!field || field.via_column_name) throw new Error("pricing-invalid-response");
  return field.column_name;
}

export function pricingInputs(binding: PricingBinding, row: PricingRow): PricingRow {
  return Object.fromEntries(binding.fields.filter((field) => field.role !== PricingFieldRole.Price)
    .map((field) => field.via_column_name ?? field.column_name).sort().map((name) => [name, row[name] ?? ""]));
}

export function pricingInputKey(binding: PricingBinding, row: PricingRow): string {
  return JSON.stringify([binding.id, binding.revision, pricingInputs(binding, row)]);
}

export function validSelectedPrice(binding: PricingBinding, row: PricingRow, selected?: SelectedPrice): selected is SelectedPrice {
  return !!selected && selected.inputKey === pricingInputKey(binding, row) && selected.amount === String(row[priceColumn(binding)] ?? "");
}

export function pricingChoicesForSave(bindings: PricingBinding[], row: PricingRow, baseline: PricingRow, existing: boolean,
  selected: Record<string, SelectedPrice>, reasons: Record<string, string>, previews: PricePreview[]): PricingChoice[] {
  const result: PricingChoice[] = [];
  for (const binding of bindings) {
    const field = priceColumn(binding);
    const amount = String(row[field] ?? "");
    const before = String(baseline[field] ?? "");
    const selection = selected[binding.id];
    const inputsChanged = existing && pricingInputKey(binding, row) !== pricingInputKey(binding, baseline);
    if (!selection && existing && !inputsChanged && amount === before) continue;
    if (!selection && !amount && !before) continue;
    if (selection && !validSelectedPrice(binding, row, selection)) throw new Error("pricing-review-again");
    if (!selection && inputsChanged && before) throw new Error("pricing-review-required");
    const preview = previews.find((preview) => preview.binding_id === binding.id);
    if (!preview || preview.outcome === PricingOutcome.Incomplete) throw new Error("pricing-complete-inputs");
    if (binding.missing_price === MissingPricePolicy.RequireMatch && preview.outcome === PricingOutcome.NoMatch) throw new Error("pricing-match-required");
    const kind = selection?.choice.kind ?? PricingChoiceKind.Manual;
    if (kind !== PricingChoiceKind.Suggestion && binding.manual_price === ManualPricePolicy.Forbidden) throw new Error("pricing-use-suggestion-required");
    const reason = kind === PricingChoiceKind.Suggestion ? "" : (reasons[binding.id] ?? "").trim();
    if (kind !== PricingChoiceKind.Suggestion && binding.require_manual_reason && !reason) throw new Error("pricing-reason-required");
    if (selection && selection.choice.fingerprint !== preview.fingerprint) throw new Error("pricing-review-again");
    result.push(selection ? { ...selection.choice, reason } : {
      binding_id: binding.id, kind, fingerprint: preview.fingerprint, reason, conversion_options: null,
    });
  }
  return result;
}
