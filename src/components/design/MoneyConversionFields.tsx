import { translate as tr } from "@/i18n";
import type { ConversionDefinition } from "@/api/tauri";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function MoneyConversionFields({ value, onChange, currency, dates, enabled }: {
  value: ConversionDefinition | null;
  onChange: (value: ConversionDefinition | null) => void;
  currency: string;
  dates: string[];
  enabled: boolean;
}) {
  const available = enabled && !!currency && dates.length > 0;
  return <>
    <Label className="flex items-center gap-3 text-sm">
      <Checkbox checked={!!value} disabled={!available} onCheckedChange={(checked) => onChange(checked ? { column: "", target_currency: currency, date_column: dates[0] } : null)} />
      {tr("builder-convert")}
    </Label>
    {dates.length === 0 && <p className="text-sm text-muted-foreground">{tr("builder-conversion-no-dates")}</p>}
    {value && <>
      <div className="space-y-2"><Label>{tr("builder-conversion-target")}</Label><Input value={value.target_currency} onChange={(event) => onChange({ ...value, target_currency: event.target.value.toUpperCase() })} /></div>
      <div className="space-y-2"><Label>{tr("builder-conversion-name")}</Label><Input value={value.column} onChange={(event) => onChange({ ...value, column: event.target.value })} /></div>
      <div className="space-y-2"><Label>{tr("builder-conversion-date")}</Label>
        <Select value={value.date_column} onValueChange={(date_column) => onChange({ ...value, date_column })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{dates.map((date) => <SelectItem key={date} value={date}>{date}</SelectItem>)}</SelectContent>
        </Select>
      </div>
    </>}
  </>;
}
