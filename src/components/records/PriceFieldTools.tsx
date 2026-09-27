import { useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { translate as tr } from "@/i18n";
import { useWorkspace } from "@/stores/app";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/lib/temporal";
import { ManualPricePolicy, MissingPricePolicy, PriceOrigin, PricingChoiceKind, PricingFieldRole, PricingOutcome,
  type PricingBinding, type PricingRecord, type PricingRule, type PricingConversion } from "@/lib/pricing";
import { priceColumn, pricingInputKey, type PricingRow } from "@/lib/forms/pricingState";
import type { RecordPricingState } from "@/hooks/useRecordPricing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";

function PriceExplanation({ rule, conversion }: { rule: PricingRule | null; conversion: PricingConversion | null }) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const navigate = useNavigate();
  async function open(reference: PricingRecord) {
    if (!await confirmDiscardUnsavedChanges()) return;
    if (useWorkspace.getState().openExactRecord(reference.table.profile_name, reference.table.table_name, reference.row_id)) navigate("/record");
  }
  return <div className="space-y-1 text-sm text-muted-foreground">
    {rule && <>
      <p>{tr(rule.customer_specific ? "pricing-customer-agreement" : "pricing-list-price", { list: rule.list_name, quantity: rule.minimum_quantity })}</p>
      <p>{tr("pricing-published-revision", { revision: rule.list_revision })} · {rule.original_price.amount} {rule.original_price.currency}</p>
      <div className="flex flex-wrap gap-2">
        {rule.entry && <Button type="button" size="sm" variant="link" onClick={() => void open(rule.entry!)}>{tr("pricing-open-entry")}</Button>}
        {rule.list && <Button type="button" size="sm" variant="link" onClick={() => void open(rule.list!)}>{tr("pricing-open-list")}</Button>}
      </div>
    </>}
    {conversion && <>
      <p>{tr("pricing-converted-by", { provider: conversion.provider, source: conversion.source })}{conversion.rate_date ? ` · ${formatTemporal(conversion.rate_date)}` : ""}</p>
      {conversion.target_units && conversion.source_units && <p>{conversion.target_units} / {conversion.source_units}</p>}
      {conversion.reason && <p>{conversion.reason}</p>}
    </>}
  </div>;
}

export function PriceFieldTools({ pricing, binding, row, baseline, existing, editing, disabled }: {
  pricing: RecordPricingState; binding: PricingBinding; row: PricingRow; baseline: PricingRow;
  existing: boolean; editing: boolean; disabled: boolean;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const preview = pricing.previews.find((price) => price.binding_id === binding.id);
  const field = priceColumn(binding);
  const amount = String(row[field] ?? "");
  const savedAmount = String(baseline[field] ?? "");
  const priceFieldId = binding.fields.find((field) => field.role === PricingFieldRole.Price)?.column_id;
  const history = pricing.history.filter((decision) => decision.price_column_id === priceFieldId);
  const changedInputs = existing && savedAmount !== "" && pricingInputKey(binding, row) !== pricingInputKey(binding, baseline);
  const selected = pricing.selectedKind(binding);
  const manualAllowed = binding.manual_price === ManualPricePolicy.Allowed;
  const actionable = !disabled && !pricing.previewLoading && !!preview && preview.outcome !== PricingOutcome.Incomplete;
  const missingFields = preview?.missing_column_ids.map((id) => binding.fields.find((field) => field.column_id === id || field.via_column_id === id))
    .map((field) => field?.via_column_name ?? field?.column_name).filter(Boolean).join(", ");
  return <div className="space-y-2 rounded-md border bg-muted/30 p-2" data-record-field-editor onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}>
    {editing && <>
      {pricing.previewLoading && <p role="status" className="text-sm">{tr("pricing-looking-up")}</p>}
      {preview?.outcome === PricingOutcome.Suggested && <p className="text-sm">{tr("pricing-suggested-price")} <strong>{preview.suggested_price!.amount} {preview.suggested_price!.currency}</strong></p>}
      {preview?.outcome === PricingOutcome.NoMatch && <p className="text-sm">{tr(binding.missing_price === MissingPricePolicy.AllowManual && manualAllowed ? "pricing-no-match-manual" : "pricing-match-required")}</p>}
      {preview?.outcome === PricingOutcome.Incomplete && <p className="text-sm">{tr("pricing-missing-fields", { fields: missingFields || tr("pricing-inputs") })}</p>}
      {changedInputs && !selected && <p role="status" className="text-sm text-warning-text">{tr("pricing-review-required")}</p>}
      {pricing.selected[binding.id] && !selected && <p role="status" className="text-sm text-warning-text">{tr("pricing-review-again")}</p>}
      {selected && <p className="text-sm">{tr(selected === PricingChoiceKind.Suggestion ? "pricing-selected-suggestion" : selected === PricingChoiceKind.Keep ? "pricing-selected-keep" : "pricing-selected-manual")}</p>}
      {preview?.rule && <details><summary className="cursor-pointer text-sm">{tr("pricing-why")}</summary><PriceExplanation rule={preview.rule} conversion={preview.conversion} /></details>}
      <div className="flex flex-wrap gap-2">
        {preview?.suggested_price && <Button type="button" size="sm" variant="outline" disabled={!actionable} onClick={() => pricing.choose(binding, PricingChoiceKind.Suggestion)}>{tr("pricing-use-suggestion")}</Button>}
        {manualAllowed && <Button type="button" size="sm" variant="outline" disabled={!actionable || !amount} onClick={() => pricing.choose(binding, PricingChoiceKind.Manual)}>{tr("pricing-use-entered")}</Button>}
        {manualAllowed && existing && savedAmount && history.length > 0 && <Button type="button" size="sm" variant="outline" disabled={!actionable} onClick={() => pricing.choose(binding, PricingChoiceKind.Keep)}>{tr("pricing-keep-agreed")}</Button>}
        <Button type="button" size="sm" variant="ghost" disabled={disabled || pricing.previewLoading} onClick={pricing.refresh}>{tr("msg-refresh")}</Button>
      </div>
      {manualAllowed && <Input aria-label={tr("pricing-reason")} placeholder={tr(binding.require_manual_reason ? "pricing-reason-required" : "pricing-reason-optional")}
        disabled={disabled} value={pricing.reasons[binding.id] ?? ""} onChange={(event) => pricing.setReason(binding.id, event.target.value)} />}
      {!manualAllowed && <p className="text-sm text-muted-foreground">{tr("pricing-use-suggestion-required")}</p>}
    </>}
    {existing && <SavedPricingHistory pricing={pricing} columnId={priceFieldId} />}
  </div>;
}

export function SavedPricingHistory({ pricing, columnId }: { pricing: RecordPricingState; columnId?: string }) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const history = columnId ? pricing.history.filter((decision) => decision.price_column_id === columnId) : pricing.history;
  return <details>
      <summary className="cursor-pointer text-sm">{tr("pricing-history")}</summary>
      {pricing.historyBusy && <p role="status">{tr("msg-loading")}</p>}
      {pricing.historyError && <ErrorAlert>{pricing.historyError}</ErrorAlert>}
      {!pricing.historyBusy && !pricing.historyError && !history.length && <p className="text-sm text-muted-foreground">{tr("pricing-no-history")}</p>}
      <div className="space-y-3">{history.map((decision) => <div key={decision.id} className="space-y-1 border-t pt-2 text-sm">
        <p><strong>{decision.accepted_price.amount} {decision.accepted_price.currency}</strong> · {tr(decision.origin === PriceOrigin.Rule ? "pricing-origin-rule" : decision.origin === PriceOrigin.Manual ? "pricing-origin-manual" : "pricing-origin-retained")}</p>
        <p>{formatTemporal(decision.created_at)} · {tr("pricing-saved-revision", { revision: decision.sale_revision })}</p>
        <p>{tr("pricing-history-inputs", { date: formatTemporal(decision.pricing_date), quantity: decision.quantity })}</p>
        {decision.reason && <p className="whitespace-pre-wrap">{decision.reason}</p>}
        {decision.suggested_price && decision.origin !== PriceOrigin.Rule && <p>{tr("pricing-suggested-at-save")} {decision.suggested_price.amount} {decision.suggested_price.currency}</p>}
        <PriceExplanation rule={decision.rule} conversion={decision.conversion} />
      </div>)}</div>
      {pricing.historyMore && <Button type="button" variant="link" disabled={pricing.historyBusy} onClick={() => void pricing.loadMoreHistory()}>{tr("pricing-more-history")}</Button>}
  </details>;
}
