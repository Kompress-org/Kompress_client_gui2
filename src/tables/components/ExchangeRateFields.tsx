import { translate as tr } from "@/i18n";
import type { ExchangeRateDefinition, LinkedValueDefinition, RowCurrencyDefinition } from "@/tables/api";
import type { ProjectionLink, ProjectionSourceTable } from "@/tables/lib/linkProjections";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { CURRENCY_FILL_LOCKED_TO_SOURCE } from "./PerRowCurrencyFields";

type BindingColumn = {
  name: string;
  field_type: string;
  required: boolean;
  currency: string;
  row_currency?: RowCurrencyDefinition | null;
  per_row_currency?: boolean;
  linked_value?: LinkedValueDefinition | null;
};

export function rateBindingOptions(columns: BindingColumn[], links: ProjectionLink[], sources: ProjectionSourceTable[],
  accountingCurrency: string, defaultCurrency = accountingCurrency, aliases: Record<string, string> = {}) {
  const currencies = new Set<string>();
  const dates: string[] = [];
  const accountingDates: string[] = [];
  const names: string[] = [];
  const amounts: string[] = [];
  for (const column of columns) {
    const row = column.row_currency;
    if (row && row.fill !== CURRENCY_FILL_LOCKED_TO_SOURCE) {
      const name = row.column || "currency";
      currencies.add(aliases[name]?.trim() || name);
    }
    const linked = column.linked_value;
    const target = linked && links.find((link) => link.name === linked.link_column)?.target;
    const source = linked && sources.find((table) => table.name === target)?.columns.find((item) => item.name === linked.source_column);
    const type = (column.field_type || source?.fieldType)?.toLowerCase();
    if (type === "currency") currencies.add(column.name);
    if (type === "date") {
      accountingDates.push(column.name);
      if (column.required) dates.push(column.name);
    }
    if (type === "text" || (type?.startsWith("link(") && type !== "link(ledger_accounts)")) names.push(column.name);
    if (type !== "money" || row || column.per_row_currency) continue;
    const currency = column.currency || (linked ? source?.currency : defaultCurrency);
    if (linked && !currency) continue;
    if (!accountingCurrency || currency === accountingCurrency) amounts.push(column.name);
  }
  return {
    currencies: [...currencies], dates, amounts, names, accountingDates,
    validRate: (rate: ExchangeRateDefinition) => currencies.has(rate.currency_column) && dates.includes(rate.basis_date_column),
  };
}

export const emptyExchangeRate = { currency_column: "", basis_date_column: "" };

export function ColumnBindingField({ label, value, options, onChange, empty }: {
  label: string; value: string; options: string[]; onChange: (value: string) => void; empty?: string;
}) {
  return <div className="space-y-2">
    <Label>{label}</Label>
    <Select value={value ? `column:${value}` : empty ? "none" : ""} disabled={!options.length && !empty}
      onValueChange={(choice) => onChange(choice === "none" ? "" : choice.slice("column:".length))}>
      <SelectTrigger className="w-full"><SelectValue placeholder={tr("td-choose-column")} /></SelectTrigger>
      <SelectContent>
        {empty && <SelectItem value="none">{empty}</SelectItem>}
        {options.map((name) => <SelectItem key={name} value={`column:${name}`}>{name}</SelectItem>)}
      </SelectContent>
    </Select>
  </div>;
}

export function ExchangeRateFields({ value, onChange, options }: {
  value: ExchangeRateDefinition; onChange: (value: ExchangeRateDefinition) => void; options: ReturnType<typeof rateBindingOptions>;
}) {
  return <>
    <ColumnBindingField label={tr("builder-rate-currency")} value={value.currency_column} options={options.currencies}
      onChange={(currency_column) => onChange({ ...value, currency_column })} />
    <ColumnBindingField label={tr("builder-rate-basis")} value={value.basis_date_column} options={options.dates}
      onChange={(basis_date_column) => onChange({ ...value, basis_date_column })} />
    {(!options.currencies.length || !options.dates.length) && <p className="text-sm text-muted-foreground">{tr("builder-rate-needs-columns")}</p>}
  </>;
}
