import { useId } from "react";
import { translate as tr } from "@/i18n";
import { parseRateDateRule, parseRateSource, RateDateRule, type RateSelectionDraft } from "@/modules/exchange_rates/currencyConversion";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Textarea } from "@/shared/ui/textarea";
import { uiText } from "@/shared/utils/uiText";

export function RateSelectionFields({ value, onChange, disabled = false, explicitOnly = false }: {
  value: RateSelectionDraft; onChange: (value: RateSelectionDraft) => void; disabled?: boolean;
  explicitOnly?: boolean;
}) {
  const id = useId();
  return <div className="space-y-3">
    {!explicitOnly && <div className="space-y-1.5">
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
    </div>}
    {value.mode === "explicit" && <>
      <div className="layout-fields grid gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-source`}>{tr("conversion-source")}</Label>
          <Select value={String(value.source)} disabled={disabled} onValueChange={(raw) => {
            const source = parseRateSource(Number(raw));
            onChange({ ...value, source });
          }}>
            <SelectTrigger id={`${id}-source`}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="1">{tr("conversion-official")}</SelectItem>
              <SelectItem value="2">{tr("conversion-saved-custom")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-rule`}>{tr("conversion-date-rule")}</Label>
          <Select value={String(value.dateRule)} disabled={disabled}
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
