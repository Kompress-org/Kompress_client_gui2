import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/shared/ui/command";
import { Input } from "@/shared/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { cn } from "@/shared/utils/utils";
import { mappingStyles } from "@/shared/utils/mappingStyles";
import type { Column, Pair, Table } from "../api";
import { asSource, matchByName, named, pickSource, sameColumn, sameSource, words, type SourceOption } from "./editing";
import { useColumns, useTables } from "./tables";

export type SourceSection = { label: string; options: SourceOption[] };

export function useLineLinks(source: Table) {
  const { entries } = useTables();
  return entries.filter(entry => entry.ref.global === source.global && entry.ref.name !== source.name)
    .flatMap(entry => entry.fields.filter(field => field.link === source.name).map(field => field.column));
}

export function useSources(source: Table, each?: Column | null): SourceSection[] {
  const { entries } = useTables();
  const header = useColumns(source);
  const line = useColumns(each?.table);
  const links = useLineLinks(source);
  const sections: SourceSection[] = [{ label: source.name, options: header.map(({ column }) => ({ column })) }];
  if (each) sections.unshift({ label: each.table.name, options: line.map(({ column }) => ({ column })) });
  for (const via of links) {
    if (each && sameColumn(via, each)) continue;
    const entry = entries.find(item => item.ref.id === via.table.id);
    const options = (entry?.fields ?? []).filter(f => !sameColumn(f.column, via)).map(({ column }) => ({ column, via }));
    const label = links.some(other => other !== via && other.table.id === via.table.id)
      ? `${via.table.name} · ${via.name}` : via.table.name;
    if (options.length) sections.push({ label, options });
  }
  return sections;
}

export function SourceChoice({ sections, selected, onChange }: {
  sections: SourceSection[]; selected?: SourceOption; onChange: (option: SourceOption) => void;
}) {
  const [open, setOpen] = useState(false);
  const label = selected ? `${selected.column.name} · ${selected.column.table.name}` : tr("connect-setup-source-column");
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <Button size="sm" variant="outline" aria-expanded={open} role="combobox" title={label}
        className={`${mappingStyles.select} w-full min-w-0 justify-between font-normal`}>
        <span className="truncate">{label}</span><ChevronDown />
      </Button>
    </PopoverTrigger>
    <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)] p-0">
      <Command>
        <CommandInput listMode="picker" placeholder={tr("connect-setup-search-columns")} />
        <CommandList>
          <CommandEmpty>{tr("connect-setup-no-columns")}</CommandEmpty>
          {sections.map(({ label, options }, i) => <CommandGroup key={i} heading={label}>
            {options.map((option, j) => <CommandItem key={j} value={`${label} ${option.column.name}`} onSelect={() => {
              setOpen(false);
              if (!selected || !sameSource(selected, option)) onChange(option);
            }}>
              {option.column.name}
              {selected && sameSource(selected, option) && <Check className="ml-auto" />}
            </CommandItem>)}
          </CommandGroup>)}
        </CommandList>
      </Command>
    </PopoverContent>
  </Popover>;
}

export function MarkColumns({ sections, table, columns, pairs, onChange }: {
  sections: SourceSection[]; table: Table; columns: Column[]; pairs: Pair[]; onChange: (pairs: Pair[]) => void;
}) {
  const [query, setQuery] = useState("");
  const filter = words(query);
  const visible = sections.map(section => ({ ...section,
    options: section.options.filter(({ column }) => words(section.label + " " + column.name).includes(filter)),
  })).filter(section => section.options.length > 0);
  const selected = (option: SourceOption) => pairs.find(pair => {
    const source = asSource(pair.value);
    return source && sameSource(source, option);
  });

  function mark(options: SourceOption[]) {
    const added = options.filter(option => !selected(option)).map(option => ({ value: pickSource(option), column: named(table) }));
    onChange(matchByName([...pairs, ...added], columns));
  }

  return <div className={mappingStyles.panel}>
    <div className="mb-2 flex flex-wrap items-center gap-2">
      <Input type="search" className="h-8 flex-[1_1_10rem]" aria-label={tr("connect-setup-search-columns")}
        placeholder={tr("connect-setup-search-columns")} value={query} onChange={event => setQuery(event.target.value)} />
      <span className="text-xs text-muted-foreground">{tr("connect-setup-marked", { count: pairs.filter(p => asSource(p.value)).length })}</span>
    </div>
    <div className="max-h-64 space-y-2 overflow-y-auto @3xl:max-h-[60vh]">
      {!visible.length && <p className="p-2 text-sm text-muted-foreground">{tr("connect-setup-no-columns")}</p>}
      {visible.map(({ label, options }) => <section key={label}>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h4 className="min-w-0 text-sm font-medium">{label}</h4>
          <Button size="xs" variant="ghost" onClick={() => mark(options)}>{tr("connect-setup-mark-all")}</Button>
        </div>
        <div className="mt-1 grid gap-1">
          {options.map(option => {
            const pair = selected(option);
            return <button key={option.column.name} type="button" aria-pressed={!!pair}
              className={cn(mappingStyles.sourceRow, "h-auto min-h-9 py-1",
                pair ? "bg-cursorline text-cursorline-foreground shadow-[inset_3px_0_0_var(--linenr-selected)]" : "hover:bg-muted")}
              onClick={() => pair ? onChange(pairs.filter(item => pair !== item)) : mark([option])}>
              <span className="flex size-4 shrink-0 items-center justify-center rounded border border-input">
                {pair && <Check className="size-4" />}
              </span>
              <span className="min-w-0">{option.column.name}</span>
            </button>;
          })}
        </div>
      </section>)}
    </div>
  </div>;
}
