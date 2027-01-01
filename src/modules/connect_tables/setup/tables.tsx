import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/shared/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { ManagedTableKind } from "@/shared/utils/protocolEnums";
import { tablesApi } from "@/tables/api";
import { TableKindFilter } from "@/tables/table_kind_filter/TableKindFilter";
import { GLOBAL_TABLES, isTableKindVisible, tableKindOf, toggleTableKindByKey, useTableKindFilter } from "@/tables/table_kind_filter/hiddenTableKinds";
import { TableLabel } from "@/tables/finder/TableLabel";
import { useTableFinder } from "@/tables/finder/useTableFinder";
import type { FinderEntry } from "@/tables/finder/tableGroups";
import { SYSTEM_COLUMNS } from "@/tables/lib/tableColumns";
import { ResourceCache } from "@/workspace/workspaceCache";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import type { Column, Table } from "../api";
import { sameTable } from "./editing";

export const CellKind = { Text: 1, Boolean: 2, Integer: 3, Decimal: 4, Money: 5, Temporal: 6, Link: 7 } as const;

export type Field = {
  column: Column;
  link?: string;
  readOnly: boolean;
  kind?: typeof CellKind[keyof typeof CellKind];
  type?: string;
  enumOptions?: string[];
  currency?: string;
};

export function isQuantity(field: Field) {
  return field.kind === CellKind.Decimal;
}

type RawColumn = {
  name: string; link_target?: string | null; column_id?: number; read_only?: boolean;
  field_type?: string; enum_options?: string[]; cell_kind?: Field["kind"]; currency?: string; child_reference?: unknown;
  linked_value?: { overridable?: boolean; link_column?: string; source_column?: string } | null;
};

type Entry = FinderEntry & { ref: Table; fields: Field[]; display: string[] };

export function fieldsOf(table: Table, columns: RawColumn[]): Field[] {
  return columns.filter(c => !c.child_reference && !SYSTEM_COLUMNS.has(c.name) && !c.name.startsWith("__")).map(c => ({
    column: { table, id: c.column_id ?? 0, name: c.name }, link: c.link_target ?? undefined,
    readOnly: !!c.read_only || !!c.linked_value && !c.linked_value.overridable,
    kind: c.cell_kind, type: c.field_type, enumOptions: c.enum_options, currency: c.currency,
  }));
}

type Catalog = {
  profile: string; entries: Entry[]; cache: ResourceCache<Field[]>; report: (error: string) => void;
};

const Tables = createContext<Catalog | null>(null);
export const useTables = () => useContext(Tables)!;

export function EditorTables({ profile, children }: { profile: string; children: ReactNode }) {
  const session = useWorkspaceSession();
  const [entries, setEntries] = useState<Entry[]>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const cache = useMemo(() => new ResourceCache<Field[]>(), [entries]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    setError("");
    void Promise.all([session.tableCatalog(profile).fetch(), session.profileDetails(profile).fetch()])
      .then(([catalog, details]) => {
        if (!active) return;
        setEntries(catalog.flatMap(table => {
          const name = table.name ?? table.table_name ?? "";
          if (!name) return [];
          const ref = { id: Number(table.id), global: !!table.global, name };
          const detail = details.tables?.find(item => Number(item.id) === ref.id);
          const behaviors = (detail as { column_behaviors?: Record<string, RawColumn> })?.column_behaviors;
          const fields = fieldsOf(ref, (detail?.columns ?? []).map(column => ({ ...behaviors?.[column.name], ...column })));
          return [{ name, table, ref, profile: table.profile_name ?? profile, fields, display: detail?.row_display_columns ?? [] }];
        }));
      }).catch(cause => { if (active) setError(translateError(cause)); });
    return () => { active = false; };
  }, [session, profile, retry]);

  return <>
    {error && <ErrorAlert>{error}
      <RefreshButton onRefresh={() => setRetry(retry + 1)} />
    </ErrorAlert>}
    {!entries && !error && <p role="status">{tr("msg-loading")}</p>}
    {entries && <Tables.Provider value={{ entries, cache, profile, report: setError }}>{children}</Tables.Provider>}
  </>;
}

// The profile describes links and projected values. Load storage types for the
// tables actually in use, sharing requests across rows and nested lookups.
export function loadFields({ profile, cache }: Pick<Catalog, "profile" | "cache">, entry: Entry): Promise<Field[]> {
  return cache.fetch(entry.name, async () => {
    const structure = await tablesApi.getTableStructure(profile, entry.name);
    const fields = fieldsOf(entry.ref, structure.columns);
    for (const field of entry.fields) {
      const physical = fields.find(f => f.column.name === field.column.name);
      if (!physical) fields.push(field);
      else if (field.readOnly) physical.readOnly = true;
    }
    return fields;
  }, { maxAgeMs: Infinity });
}

export function useColumns(table?: Table | null, through?: Column[]) {
  const { profile, entries, cache, report } = useTables();
  const entry = table && entries.find(item => sameTable(item.ref, table));
  const path = useMemo(() => entry ? [entry, ...(through ?? []).flatMap(link =>
    entries.find(item => sameTable(item.ref, link.table)) ?? [])] : [], [entry, entries, through]);
  const [loaded, setLoaded] = useState<{ path: Entry[]; fields: Field[] }>();
  useEffect(() => {
    if (!path.length) return;
    let active = true;
    void Promise.all(path.map(entry => loadFields({ profile, cache }, entry))).then(fields => {
      if (active) setLoaded({ path, fields: fields.flat() });
    }).catch(cause => { if (active) report(translateError(cause)); });
    return () => { active = false; };
  }, [path, cache, profile, report]);
  return loaded?.path === path ? loaded.fields : path.flatMap(item => item.fields);
}

// Locked tables can be read, never written to.
const WRITABLE_FILTERS = [ManagedTableKind.Dynamic, GLOBAL_TABLES, ManagedTableKind.SystemEditable] as const;
// A list of the profile's own tables offers no global ones.
const OWN_FILTERS = [ManagedTableKind.Dynamic, ManagedTableKind.SystemEditable] as const;

export function TablePicker({ label, table, own, sources, onPick }: {
  label: string; table: Table; own?: boolean; sources?: Table[]; onPick: (table: Table, fields: Field[]) => void;
}) {
  const { entries } = useTables();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const hiddenKinds = useTableKindFilter(state => state.hidden);
  const writable = !!sources || !!own;
  const filters = own ? OWN_FILTERS : writable ? WRITABLE_FILTERS : undefined;
  const options = useMemo(() => entries.filter(entry => {
    if (own && entry.ref.global) return false;
    if (sources?.some(source => sameTable(source, entry.ref))) return false;
    const kind = tableKindOf(entry.table);
    if (writable && kind === ManagedTableKind.SystemLocked) return false;
    return isTableKindVisible(kind, entry.ref.global, hiddenKinds, sameTable(entry.ref, table));
  }), [entries, own, sources, writable, hiddenKinds, table]);
  const { rows, searching, toggle } = useTableFinder("selector", options, query);
  return <Popover open={open} onOpenChange={next => { setOpen(next); setQuery(""); }}>
    <PopoverTrigger asChild>
      <Button variant="outline" role="combobox" aria-expanded={open} aria-label={label}
        className="w-full min-w-0 justify-between font-normal">
        <span className="truncate">{table.name || tr("td-choose-table")}</span><ChevronDown />
      </Button>
    </PopoverTrigger>
    <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)] p-0">
      <Command shouldFilter={false}>
        <CommandInput listMode="picker" placeholder={tr("nav-sidebar-filter-tables")} value={query} onValueChange={setQuery}
          onKeyDown={event => { toggleTableKindByKey(event, filters); }} />
        <TableKindFilter shortcuts filters={filters} className="border-b p-1.5" />
        <CommandList className="max-h-[min(26rem,60vh)] p-1">
          <CommandEmpty>{tr("gui-no-tables-match")}</CommandEmpty>
          {rows.map(row => {
            if (row.kind === "table") {
              const { entry } = row.table;
              return <CommandItem key={row.key} value={row.key} aria-current={sameTable(entry.ref, table)}
                className={row.grouped ? "pl-8" : ""} onSelect={() => {
                  setOpen(false);
                  if (!sameTable(entry.ref, table)) onPick(entry.ref, entry.fields);
                }}>
                <span className="min-w-0 break-words"><TableLabel name={entry.name} column={row.match.column} /></span>
              </CommandItem>;
            }
            return searching ? <div key={row.key} className="px-2 py-1 text-sm font-medium">{row.group.label}</div>
              : <CommandItem key={row.key} value={row.key} aria-expanded={row.open} onSelect={() => toggle(row)}>
                <ChevronRight className={row.open ? "rotate-90" : ""} />{row.group.label}
                <span className="ml-auto text-xs text-muted-foreground">{row.count}</span>
              </CommandItem>;
          })}
        </CommandList>
      </Command>
    </PopoverContent>
  </Popover>;
}
