import { translate as tr } from "@/i18n";
import type { RowCurrencyDefinition } from "@/api/tauri";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type PerRowCurrency = { column: string; link: string; source: string; locked: boolean };

export const PER_ROW_CURRENCY = "per_row";
export const emptyPerRowCurrency: PerRowCurrency = { column: "", link: "", source: "", locked: false };

const CURRENCY_FILL_MANUAL = 1;
const CURRENCY_FILL_DEFAULT_FROM_SOURCE = 2;
const CURRENCY_FILL_LOCKED_TO_SOURCE = 3;
const BY_HAND = "by_hand";

export function rowCurrencyDefinition(value: PerRowCurrency): RowCurrencyDefinition {
  const fill = !value.link ? CURRENCY_FILL_MANUAL : value.locked ? CURRENCY_FILL_LOCKED_TO_SOURCE : CURRENCY_FILL_DEFAULT_FROM_SOURCE;
  return { column: value.column.trim(), fill, source_link_column: value.link, source_column: value.source };
}

/** Who fills a per-row currency column, and what it is called. */
export function PerRowCurrencyFields({ value, onChange, links, sourceColumnsOf }: {
  value: PerRowCurrency;
  onChange: (value: PerRowCurrency) => void;
  links: { name: string; target: string }[];
  sourceColumnsOf: (target: string) => { name: string }[];
}) {
  const sourceColumns = sourceColumnsOf(links.find((link) => link.name === value.link)?.target ?? "");
  return <>
    <div className="space-y-2">
      <Label>{tr("builder-currency-column")}</Label>
      <Input value={value.column} placeholder="currency" onChange={(event) => onChange({ ...value, column: event.target.value })} />
    </div>
    <div className="space-y-2">
      <Label>{tr("builder-currency-fill")}</Label>
      <Select value={value.link || BY_HAND} onValueChange={(link) => onChange({ ...value, link: link === BY_HAND ? "" : link, source: "" })}>
        <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={BY_HAND}>{tr("builder-currency-fill-manual")}</SelectItem>
          {links.map((link) => <SelectItem key={link.name} value={link.name}>{link.name}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
    {value.link && <>
      <div className="space-y-2">
        <Label>{tr("builder-currency-source-column")}</Label>
        <Select value={value.source} onValueChange={(source) => onChange({ ...value, source })}>
          <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            {sourceColumns.map((column) => <SelectItem key={column.name} value={column.name}>{column.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <Label className="flex min-h-8 cursor-pointer items-center gap-3 text-sm">
        <Checkbox checked={value.locked} onCheckedChange={(locked) => onChange({ ...value, locked: !!locked })} />
        {tr("builder-currency-source-locked")}
      </Label>
    </>}
  </>;
}
