import { useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { useRecordPricing } from "@/modules/pricing/hooks/useRecordPricing";
import { priceColumn, pricingReviewSignature, type PricingReview, type PricingRow } from "@/modules/pricing/lib/pricingState";
import { ManualPricePolicy, type PricingBinding } from "@/modules/pricing/lib/pricing";
import { PriceFieldTools } from "../../../modules/pricing/components/PriceFieldTools";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";

export function GridPricingReview({ profile, table, recordId, revision, row, baseline, previous, onClose, onApply }: {
  profile: string; table: string; recordId: string; revision: string; row: PricingRow; baseline: PricingRow; previous?: PricingReview;
  onClose: () => void; onApply: (amounts: Record<string, string>, bindings: PricingBinding[], review: PricingReview) => void;
}) {
  const [draft, setDraft] = useState(row);
  const [error, setError] = useState("");
  const pricing = useRecordPricing({ profile, table, recordId, revision: recordId ? revision : null,
    row: draft, baseline, enabled: true, editing: true, initialDraft: previous?.draft,
    onAmount: (column, amount) => setDraft((before) => ({ ...before, [column]: amount })) });
  function apply() {
    try {
      const choices = pricing.choicesForSave() ?? [];
      const amounts = Object.fromEntries(pricing.bindings.map((binding) => [priceColumn(binding), String(draft[priceColumn(binding)] ?? "")]));
      onApply(amounts, pricing.bindings, { choices, draft: pricing.draft, signature: pricingReviewSignature(pricing.bindings, draft, revision) });
    } catch (cause) {
      setError(cause instanceof Error && cause.message.startsWith("pricing-") ? tr(cause.message) : translateError(cause));
    }
  }
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-h-[90vh] overflow-auto">
      <DialogHeader><DialogTitle>{tr("pricing-grid-review")}</DialogTitle><DialogDescription>{tr("pricing-grid-review-description")}</DialogDescription></DialogHeader>
      {(pricing.setupLoading || pricing.previewLoading) && <p role="status">{tr("pricing-looking-up")}</p>}
      {(pricing.setupError || pricing.previewError || error) && <ErrorAlert>{pricing.setupError || pricing.previewError || error}</ErrorAlert>}
      {pricing.bindings.map((binding) => <div key={binding.id} className="space-y-2">
        <Label htmlFor={`grid-price-${binding.id}`}>{priceColumn(binding)} · {binding.currency}</Label>
        <Input id={`grid-price-${binding.id}`} inputMode="decimal" value={String(draft[priceColumn(binding)] ?? "")}
          disabled={binding.manual_price === ManualPricePolicy.Forbidden}
          onChange={(event) => setDraft((before) => ({ ...before, [priceColumn(binding)]: event.target.value }))} />
        <PriceFieldTools pricing={pricing} binding={binding} row={draft} baseline={baseline} existing={!!recordId} editing disabled={false} />
      </div>)}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>{tr("common-cancel")}</Button>
        <Button type="button" disabled={pricing.setupLoading || pricing.previewLoading || !!pricing.setupError} onClick={apply}>{tr("pricing-apply-to-row")}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
