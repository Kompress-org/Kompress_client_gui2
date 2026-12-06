import { formatTemporal, isCanonicalDate } from "@/shared/temporal/temporal";
import { useEffect, useRef, useState } from "react";
import { exchangeRatesApi } from "@/modules/exchange_rates/api";
import { translate as tr, translateError } from "@/i18n";
import { defaultRateSelection, exchangeRateSelection, type ConversionPreviewResult } from "@/modules/exchange_rates/currencyConversion";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Hint } from "@/shared/ui/hint";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { RateSelectionFields } from "./RateSelectionFields";
import { ConversionEvidence } from "./ConversionEvidence";

export function ConversionPreview({ profile }: { profile: string }) {
  return <ProfileConversionPreview key={profile} profile={profile} />;
}

function ProfileConversionPreview({ profile }: { profile: string }) {
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("");
  const [basisDate, setBasisDate] = useState("");
  const [selection, setSelection] = useState(defaultRateSelection);
  const [result, setResult] = useState<ConversionPreviewResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  useEffect(() => () => { sequence.current += 1; }, []);

  function changed() { sequence.current += 1; setResult(null); setError(""); setBusy(false); }

  async function preview() {
    const request = ++sequence.current;
    setResult(null);
    setError("");
    setBusy(true);
    try {
      if (!/^-?\d+(?:\.\d+)?$/.test(amount.trim()) || !/^[A-Z]{3}$/.test(currency) || !isCanonicalDate(basisDate)) {
        throw new Error("conversion-preview-input-required");
      }
      const response = await exchangeRatesApi.previewConversion({
        profile_name: profile, original: { amount: amount.trim(), currency },
        conversion_basis_date: basisDate, exchange_rate_selection: exchangeRateSelection(selection),
      });
      if (request === sequence.current) setResult(response);
    } catch (cause) {
      if (request === sequence.current) setError(cause instanceof Error && cause.message.startsWith("conversion-") ? tr(cause.message) : translateError(cause));
    } finally {
      if (request === sequence.current) setBusy(false);
    }
  }

  return <Card>
    <CardHeader><CardTitle className="flex items-center gap-1.5">{tr("conversion-preview")}<Hint id="conversion-preview-hint" /></CardTitle></CardHeader>
    <CardContent className="space-y-4">
      <div className="layout-cards grid gap-3">
        <div className="space-y-1.5"><Label htmlFor="conversion-amount">{tr("conversion-original-amount")}</Label>
          <Input id="conversion-amount" value={amount} inputMode="decimal" onChange={(event) => { changed(); setAmount(event.target.value); }} /></div>
        <div className="space-y-1.5"><Label htmlFor="conversion-currency">{tr("td-currency")}</Label>
          <Input id="conversion-currency" value={currency} maxLength={3} onChange={(event) => { changed(); setCurrency(event.target.value.toUpperCase()); }} /></div>
        <div className="space-y-1.5"><Label htmlFor="conversion-basis">{tr("conversion-basis-date")}</Label>
          <Input id="conversion-basis" type="date" value={basisDate} onChange={(event) => { changed(); setBasisDate(event.target.value); }} /></div>
      </div>
      <RateSelectionFields value={selection} onChange={(value) => { changed(); setSelection(value); }} />
      <Button disabled={busy || !profile} onClick={() => void preview()}>{tr(busy ? "msg-working" : "conversion-preview")}</Button>
      {error && <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>}
      {result && <div className="space-y-2 rounded-md border p-3">
        <p className="font-semibold">{result.original.amount} {result.original.currency} → {result.converted.amount} {result.converted.currency}</p>
        <p className="text-sm">{tr("rates-rate-date")}: {formatTemporal(result.rate_date ?? "") || "—"} · {tr("gui-rate-source")}: {result.source_id || "—"}</p>
        {result.foreign_units && <p className="text-sm">{result.accounting_units} {result.converted.currency} = {result.foreign_units} {result.foreign_currency}</p>}
        {result.selection_reason && <p className="text-sm whitespace-pre-wrap">{result.selection_reason}</p>}
        <ConversionEvidence moduleId={result.module_id} evidenceJson={result.provider_evidence_json} />
      </div>}
    </CardContent>
  </Card>;
}
