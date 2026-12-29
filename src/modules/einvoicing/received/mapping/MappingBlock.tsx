import { useState } from "react";
import { ArrowRight, Check, ChevronDown, Plus, X } from "lucide-react";
import { translate as tr } from "@/i18n";
import { cellText } from "@/modules/connect_tables/review/values";
import { words } from "@/modules/connect_tables/setup/editing";
import { Button } from "@/shared/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/shared/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { ItemKind } from "../checklist/model";
import type { MappedColumn, MappedTable } from "./api";
import { assign, destinations, move, removedCalculation } from "./state";

const kinds = {
  [ItemKind.Document]: "invoice-map-document",
  [ItemKind.Vat]: "invoice-map-vat",
  [ItemKind.Line]: "invoice-map-line",
};
type Option = { key: string; label: string; example?: string };

function OptionText({ option: { label, example } }: { option: Option }) {
  return <span className="min-w-0 text-left [overflow-wrap:anywhere]">
    <bdi>{label}</bdi>{example && <bdi className="ml-2 text-muted-foreground">{example}</bdi>}
  </span>;
}

function Choice({ label, options, selected, add, onChoose }: {
  label: string; options: Option[]; selected?: string; add?: boolean; onChoose: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find(option => option.key === selected);
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <Button size="sm" variant="outline" role="combobox" aria-expanded={open} aria-label={add ? tr("invoice-map-add") : current ? `${label} · ${current.label}` : label}
        className={add ? "w-fit" : "h-auto min-h-8 w-full min-w-0 justify-between py-1 font-normal whitespace-normal"}>
        {add ? <><Plus />{tr("invoice-map-add")}</> : <>{current ? <OptionText option={current} /> : label}<ChevronDown /></>}
      </Button>
    </PopoverTrigger>
    <PopoverContent align="start" className="w-96 max-w-[calc(100vw-2rem)] p-0">
      <Command defaultValue={current && String(options.indexOf(current))}
        filter={(_, query, keywords) => words(keywords?.join(" ") ?? "").includes(words(query)) ? 1 : 0}>
        <CommandInput listMode="picker" placeholder={label} />
        <CommandList>
          <CommandEmpty>{tr("msg-no-results")}</CommandEmpty>
          {open && options.map((option, index) => <CommandItem key={option.key} value={String(index)} keywords={[option.label, option.example ?? ""]}
            onSelect={() => {
              setOpen(false);
              if (option.key !== selected) onChoose(option.key);
            }}>
            <OptionText option={option} />{option.key === selected && <Check className="ml-auto" />}
          </CommandItem>)}
        </CommandList>
      </Command>
    </PopoverContent>
  </Popover>;
}

const columnOption = ({ column }: MappedColumn) => ({ key: column, label: column });
const pair = "grid min-w-0 grid-cols-[minmax(0,3fr)_auto_minmax(0,2fr)] items-center gap-2";

export function MappingBlock({ table, rows, showLink, edit }: {
  table: MappedTable; rows: MappedColumn[]; showLink: boolean; edit?: (rows: MappedColumn[]) => void;
}) {
  const [adding, setAdding] = useState<string>();
  const guard = useDraftAction([rows, !!edit]);
  const available = destinations(table, rows);
  const pending = available.find(item => item.column === adding);
  const source = tr("invoice-map-source"), destination = tr("invoice-map-column");
  // The server gives calculations first, then row values, then values for the whole invoice.
  const values = table.values.map(({ key, label, kind, example, example_display }) => ({
    key, label: kind === ItemKind.Document && kind !== table.kind ? `${label} · ${tr(kinds[kind])}` : label,
    example: cellText(example, example_display),
  }));
  function chooseValue(column: MappedColumn, fresh = false) {
    const fitting = new Set(column.fitting);
    const options: Option[] = values.filter(item => fitting.has(item.key));
    if (!fresh && !column.required) options.unshift({ key: "", label: tr("invoice-map-empty") });
    return <Choice label={fresh ? tr("invoice-map-choose-value") : source} options={options} selected={fresh ? undefined : column.value}
      onChoose={value => {
        const next = assign(rows, column, value);
        const lost = removedCalculation(table, rows, next);
        void guard(lost ? {
          title: lost.label, description: tr("invoice-map-lost", { editor: tr("connect-title") }),
          confirmLabel: tr("common-remove"), destructive: true,
        } : null, () => {
          edit?.(next);
          if (fresh) setAdding(undefined);
        });
      }} />;
  }
  return <section className="grid min-w-0 gap-2 rounded-lg border p-3">
    <h2 className="font-semibold"><bdi>{table.table}</bdi>{showLink && <> · <bdi>{table.link_column}</bdi></>}
      <span className="ml-2 font-normal text-muted-foreground">{tr(kinds[table.kind])}</span>
    </h2>
    {table.form_only && <p className="text-muted-foreground">{tr("connect-setup-form-only")}</p>}
    {(rows.length > 0 || pending) && <div className={pair + " text-xs font-medium text-muted-foreground"}>
      <span>{source}</span><span className="size-4" /><span>{destination}</span>
    </div>}
    {rows.map(row => {
      const current = values.find(item => item.key === row.value);
      const columns = destinations(table, rows, row);
      return <div key={row.column} className={pair}>
        {edit ? chooseValue(row) : current && <OptionText option={current} />}
        <ArrowRight aria-hidden className="size-4 text-muted-foreground" />
        {edit && columns.length > 1 ? <Choice label={destination} options={columns.map(columnOption)} selected={row.column}
          onChoose={name => {
            if (name === adding) setAdding(undefined);
            edit(move(rows, row, columns.find(item => item.column === name)!));
          }} />
          : <bdi className="px-2">{row.column}</bdi>}
      </div>;
    })}
    {edit && available.length > 0 && (pending ? <div className={pair}>
      {chooseValue(pending, true)}
      <ArrowRight aria-hidden className="size-4 text-muted-foreground" />
      <div className="flex items-center justify-between gap-1 pl-2">
        <bdi>{pending.column}</bdi>
        <Button size="icon-sm" variant="ghost" aria-label={tr("common-cancel")} onClick={() => setAdding(undefined)}><X /></Button>
      </div>
    </div> : <Choice label={tr("connect-setup-column")} add options={available.map(columnOption)} onChoose={setAdding} />)}
  </section>;
}
