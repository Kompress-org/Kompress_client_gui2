import { useLayoutEffect, useRef, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { currentGeneration } from "@/connection_management/context";
import { recordsApi } from "@/records/api";
import { useConfirm } from "@/shared/layout/ConfirmDialogProvider";
import { ManualPricePolicy, MissingPricePolicy, type PricingBinding } from "@/modules/pricing/lib/pricing";
import { rulesOf, type PricingRules } from "@/modules/pricing/lib/pricingRules";
import { savePricingRules } from "@/modules/pricing/lib/pricingRulesRecords";
import { ManualPrice, MissingPrice, type ManualPrice as ManualPriceValue, type MissingPrice as MissingPriceValue } from "@/modules/pricing/lib/pricingSetup";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Hint } from "@/shared/ui/hint";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";

export function PricingRulesEditor({ profile, binding, disabled, onSaved }: {
  profile: string; binding: PricingBinding; disabled: boolean; onSaved: () => void;
}) {
  const rules = rulesOf(binding, ManualPricePolicy.Allowed, MissingPricePolicy.AllowManual);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const confirm = useConfirm();
  const running = useRef(false);
  const revision = useRef(0);
  useLayoutEffect(() => () => { revision.current++; }, [profile, binding, disabled]);

  async function change(patch: Partial<PricingRules>) {
    if (disabled || running.current) return;
    running.current = true;
    const request = revision.current;
    const generation = currentGeneration();
    const current = () => request === revision.current && generation === currentGeneration();
    setBusy(true); setError("");
    try {
      const saved = await savePricingRules({
        api: recordsApi, profile, target: binding, before: rules, rules: { ...rules, ...patch }, current,
        confirm: changes => confirm({
          title: tr("pricing-relax-title", { binding: binding.name }),
          description: changes.map(key => tr(key)).join(" "),
          confirmLabel: tr("pricing-relax-action"), tone: "warning",
        }),
      });
      if (saved && current()) onSaved();
    } catch (cause) { if (current()) setError(translateError(cause)); }
    finally { running.current = false; setBusy(false); }
  }

  return <div className="space-y-3 rounded-md border p-4 max-sm:p-3">
    <fieldset disabled={disabled || busy} className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-sm">
        <span className="flex items-center gap-1.5">{tr("pricing-setup-missing")}<Hint id="pricing-rules-missing-help" /></span>
        <Select value={rules.missing} onValueChange={(next) => void change({ missing: next as MissingPriceValue })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={MissingPrice.AllowManual}>{tr("pricing-setup-missing-manual")}</SelectItem>
            <SelectItem value={MissingPrice.RequireMatch}>{tr("pricing-setup-missing-block")}</SelectItem>
          </SelectContent>
        </Select>
      </label>
      <label className="grid gap-1 text-sm">
        <span className="flex items-center gap-1.5">{tr("pricing-setup-manual")}<Hint id="pricing-rules-manual-help" /></span>
        <Select value={rules.manual} onValueChange={(next) => void change({ manual: next as ManualPriceValue })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ManualPrice.Allowed}>{tr("pricing-setup-manual-allowed")}</SelectItem>
            <SelectItem value={ManualPrice.Forbidden}>{tr("pricing-setup-manual-forbidden")}</SelectItem>
          </SelectContent>
        </Select>
      </label>
      <label className="grid gap-1 text-sm sm:col-span-2">
        <span className="flex items-center gap-2">
          <input type="checkbox" checked={rules.requireReason} onChange={(event) => void change({ requireReason: event.target.checked })} />
          {tr("pricing-setup-reason")}
          <Hint id="pricing-rules-reason-help" />
        </span>
      </label>
    </fieldset>
    {error && <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>}
  </div>;
}
