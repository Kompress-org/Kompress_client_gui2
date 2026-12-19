import { translate as tr } from "@/i18n";
import { rateDraft, type Rate, type RateDraft } from "@/tables/lib/rateGroups";
import { Checkbox } from "@/shared/ui/checkbox";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";

export function MoneyConversionFields({ value, onChange, currency, dates, enabled, groups, ownerGroups, standalone, sources }: {
  value: RateDraft | null;
  onChange: (value: RateDraft | null) => void;
  currency: string;
  dates: string[];
  enabled: boolean;
  groups: Rate[];
  ownerGroups: Rate[];
  standalone: boolean;
  sources: string[];
}) {
  const local = standalone ? [] : groups;
  const available = enabled && !!currency && !!(dates.length || local.length || ownerGroups.length);
  const initial = () => {
    const draft = rateDraft(currency, dates[0]);
    if (!dates.length) {
      if (local.length) draft.existing = local[0].name;
      else if (ownerGroups.length) draft.definition = { ...ownerGroups[0].definition, date_column: "", owner_rate_column: ownerGroups[0].name };
    }
    return draft;
  };
  const draft = value ?? initial();
  const rate = draft.definition;
  const choice = draft.existing ? `local:${draft.existing}` : rate.owner_rate_column ? `owner:${rate.owner_rate_column}` : "new";
  const update = (patch: Partial<typeof rate>) => onChange({ ...draft, definition: { ...rate, ...patch } });
  return <>
    {!standalone && <Label className="flex items-center gap-3 text-sm">
      <Checkbox checked={!!value} disabled={!available && !value} onCheckedChange={(checked) => onChange(checked ? initial() : null)} />
      {tr("builder-convert")}
    </Label>}
    {!dates.length && !local.length && !ownerGroups.length && <p className="text-sm text-muted-foreground">{tr("builder-conversion-no-dates")}</p>}
    {(standalone || value) && <>
      {!!(local.length || ownerGroups.length) && <div className="space-y-2"><Label>{tr("builder-rate-selection")}</Label>
        <Select value={choice} onValueChange={(key) => {
          const owner = ownerGroups.find(group => key === `owner:${group.name}`);
          onChange({ ...rateDraft(currency, dates[0]), column: draft.column,
            existing: key.startsWith("local:") ? key.slice(6) : "",
            definition: owner ? { ...owner.definition, owner_rate_column: owner.name, date_column: "" }
              : rateDraft(currency, dates[0]).definition });
        }}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {!!dates.length && <SelectItem value="new">{tr("builder-rate-new")}</SelectItem>}
            {local.map(({ name }) => <SelectItem key={name} value={`local:${name}`}>{name}</SelectItem>)}
            {ownerGroups.map(({ name }) => <SelectItem key={name} value={`owner:${name}`}>{tr("builder-rate-owner", { name })}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>}
      {!standalone && !draft.existing && <div className="space-y-2"><Label>{tr("builder-rate-name")}</Label>
        <Input value={draft.name} placeholder={rate.owner_rate_column} onChange={(event) => onChange({ ...draft, name: event.target.value })} />
        <p className="text-sm text-muted-foreground">{tr("builder-rate-help")}</p>
      </div>}
      {standalone && <div className="space-y-2"><Label>{tr("builder-rate-source")}</Label>
        {!!sources.length && <Select value={rate.source_currency_column ? `field:${rate.source_currency_column}` : "fixed"}
          onValueChange={(key) => update({ source_currency_column: key === "fixed" ? "" : key.slice(6), source_currency: "" })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="fixed">{tr("builder-rate-fixed")}</SelectItem>
            {sources.map(name => <SelectItem key={name} value={`field:${name}`}>{name}</SelectItem>)}
          </SelectContent>
        </Select>}
        {!rate.source_currency_column && <Input maxLength={3} value={rate.source_currency} placeholder="CZK" onChange={event => update({ source_currency: event.target.value.toUpperCase() })} />}
      </div>}
      {rate.owner_rate_column && <p className="text-sm text-muted-foreground">{tr("builder-rate-owner-help")}</p>}
      {!draft.existing && <div className="space-y-2"><Label>{tr("builder-conversion-target")}</Label>
        <Input readOnly={!!rate.owner_rate_column} maxLength={3} value={rate.target_currency} onChange={(event) => update({ target_currency: event.target.value.toUpperCase() })} />
      </div>}
      {!standalone && <div className="space-y-2"><Label>{tr("builder-conversion-name")}</Label>
        <Input value={draft.column} onChange={(event) => onChange({ ...draft, column: event.target.value })} />
      </div>}
      {!draft.existing && !rate.owner_rate_column && <div className="space-y-2"><Label>{tr("builder-conversion-date")}</Label>
        <Select value={rate.date_column} onValueChange={(date_column) => update({ date_column })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{dates.map((date) => <SelectItem key={date} value={date}>{date}</SelectItem>)}</SelectContent>
        </Select>
      </div>}
    </>}
  </>;
}
