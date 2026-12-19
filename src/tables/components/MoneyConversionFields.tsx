import { useState } from "react";
import { translate as tr } from "@/i18n";
import type { ConversionDefinition } from "@/tables/api";
import { reuseRate, type RateGroup } from "@/tables/lib/rateGroups";
import { Checkbox } from "@/shared/ui/checkbox";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";

export function MoneyConversionFields({ value, onChange, currency, dates, enabled, groups, ownerGroups }: {
  value: ConversionDefinition | null;
  onChange: (value: ConversionDefinition | null) => void;
  currency: string;
  dates: string[];
  enabled: boolean;
  groups: RateGroup[];
  ownerGroups: RateGroup[];
}) {
  const available = enabled && !!currency && dates.length > 0;
  const [typing, setTyping] = useState(false);
  const choices = [
    ...groups.map((group) => ({ group, owner: false })),
    ...ownerGroups.filter(({ conversion }) => !groups.some((g) => g.conversion.rate_group === conversion.rate_group))
      .map((group) => ({ group, owner: true })),
  ];
  const current = typing ? -1 : choices.findIndex(({ group, owner }) => value?.rate_group === group.conversion.rate_group
    && value.inherit_owner_rate === (owner || group.conversion.inherit_owner_rate));
  const existing = current >= 0 ? choices[current] : undefined;
  return <>
    <Label className="flex items-center gap-3 text-sm">
      <Checkbox checked={!!value} disabled={!available && !value} onCheckedChange={(checked) => onChange(checked ? { column: "", target_currency: currency, date_column: dates[0], rate_group: "", inherit_owner_rate: false } : null)} />
      {tr("builder-convert")}
    </Label>
    {dates.length === 0 && <p className="text-sm text-muted-foreground">{tr("builder-conversion-no-dates")}</p>}
    {value && <>
      {choices.length > 0 && <div className="space-y-2"><Label>{tr("builder-rate-selection")}</Label>
        <Select value={String(current)} onValueChange={(key) => {
          setTyping(false);
          const choice = choices[Number(key)];
          onChange(choice ? reuseRate(value, choice.group, choice.owner) : { ...value, rate_group: "", inherit_owner_rate: false });
        }}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="-1">{tr("builder-rate-new")}</SelectItem>
            {choices.map(({ group, owner }, index) => <SelectItem key={group.conversion.rate_group} value={String(index)}>
              {owner || group.conversion.inherit_owner_rate ? tr("builder-rate-owner", { name: group.conversion.rate_group }) : group.conversion.rate_group}
            </SelectItem>)}
          </SelectContent>
        </Select>
      </div>}
      {!existing && <div className="space-y-2"><Label>{tr("builder-rate-name")}</Label>
        <Input value={value.rate_group} onChange={(event) => {
          setTyping(true);
          onChange({ ...value, rate_group: event.target.value, inherit_owner_rate: false });
        }} />
        <p className="text-sm text-muted-foreground">{tr("builder-rate-help")}</p>
      </div>}
      {value.inherit_owner_rate && <p className="text-sm text-muted-foreground">{tr("builder-rate-owner-help")}</p>}
      <div className="space-y-2"><Label>{tr("builder-conversion-target")}</Label><Input readOnly={!!existing} value={value.target_currency} onChange={(event) => onChange({ ...value, target_currency: event.target.value.toUpperCase() })} /></div>
      <div className="space-y-2"><Label>{tr("builder-conversion-name")}</Label><Input value={value.column} onChange={(event) => onChange({ ...value, column: event.target.value })} /></div>
      <div className="space-y-2"><Label>{tr("builder-conversion-date")}</Label>
        <Select value={value.date_column} disabled={!!existing && !existing.owner} onValueChange={(date_column) => onChange({ ...value, date_column })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{dates.map((date) => <SelectItem key={date} value={date}>{date}</SelectItem>)}</SelectContent>
        </Select>
      </div>
    </>}
  </>;
}
