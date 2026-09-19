import { useId } from "react";
import { translate as tr } from "@/i18n";
import { parseRateDateRule, parseRateSource, RateDateRule, RateSource, type RateSelectionDraft } from "@/lib/currencyConversion";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { uiText } from "@/lib/uiText";

export function RateSelectionFields({ value, onChange, disabled = false }: {
  value: RateSelectionDraft; onChange: (value: RateSelectionDraft) => void; disabled?: boolean;
}) {
  const id = useId();
  return <div className="space-y-3">
    <div className="space-y-1.5">
      <Label htmlFor={`${id}-mode`}>{tr("conversion-selection")}</Label>
      <Select value={value.mode} disabled={disabled} onValueChange={(mode) => {
        if (mode === "automatic" || mode === "explicit") onChange({ ...value, mode });
      }}>
        <SelectTrigger id={`${id}-mode`}><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="automatic">{tr("conversion-automatic")}</SelectItem>
          <SelectItem value="explicit">{tr("conversion-explicit")}</SelectItem>
        </SelectContent>
      </Select>
    </div>
    {value.mode === "explicit" && <>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-source`}>{tr("conversion-source")}</Label>
          <Select value={String(value.source)} disabled={disabled} onValueChange={(raw) => {
            const source = parseRateSource(Number(raw));
            onChange({ ...value, source, dateRule: source === RateSource.Manual ? RateDateRule.SpecificDate : value.dateRule });
          }}>
            <SelectTrigger id={`${id}-source`}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="1">{tr("conversion-official")}</SelectItem>
              <SelectItem value="2">{tr("conversion-saved-custom")}</SelectItem>
              <SelectItem value="3">{tr("conversion-manual")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-rule`}>{tr("conversion-date-rule")}</Label>
          <Select value={String(value.dateRule)} disabled={disabled || value.source === RateSource.Manual}
            onValueChange={(raw) => onChange({ ...value, dateRule: parseRateDateRule(Number(raw)) })}>
            <SelectTrigger id={`${id}-rule`}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="1">{tr("conversion-previous-publication")}</SelectItem>
              <SelectItem value="2">{tr("conversion-on-or-before")}</SelectItem>
              <SelectItem value="3">{tr("conversion-specific-date")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {value.dateRule === RateDateRule.SpecificDate && <div className="space-y-1.5">
          <Label htmlFor={`${id}-date`}>{tr("conversion-specific-date")}</Label>
          <Input id={`${id}-date`} type="date" disabled={disabled} value={value.specificDate} onChange={(event) => onChange({ ...value, specificDate: event.target.value })} />
        </div>}
        {value.source === RateSource.Manual && <div className="space-y-1.5">
          <Label htmlFor={`${id}-rate`}>{tr("conversion-manual-rate")}</Label>
          <Input id={`${id}-rate`} inputMode="decimal" disabled={disabled} value={value.manualRate} onChange={(event) => onChange({ ...value, manualRate: event.target.value })} />
        </div>}
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-provider`}>{tr("conversion-provider-optional")}</Label>
          <Input id={`${id}-provider`} disabled={disabled} value={value.sourceId} onChange={(event) => onChange({ ...value, sourceId: event.target.value })} placeholder={tr("conversion-default-provider")} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-reason`}>{tr("conversion-reason")}</Label>
        <Textarea id={`${id}-reason`} disabled={disabled} value={value.reason} onChange={(event) => onChange({ ...value, reason: event.target.value })} maxLength={1000} />
        <p className={uiText.hint}>{tr("conversion-reason-hint")}</p>
      </div>
    </>}
  </div>;
}
