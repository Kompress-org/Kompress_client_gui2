import { Search } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { translate as tr } from "@/i18n";
import { Input } from "@/shared/ui/input";
import { mappingStyles } from "@/shared/utils/mappingStyles";
import { cn } from "@/shared/utils/utils";
import type { Column, Match, Pair, Table } from "../api";
import { Add, ColumnChoice, Conditions, Remove } from "./controls";
import { emptyPair, matchByName, named, replace, sameColumn } from "./editing";
import { useColumns, type Field } from "./tables";
import { ValueEditor, useValues } from "./ValueEditor";

export function Pairs({ table, fields, pairs, newColumns, mapped, findOnly, onChange }: {
  table: Table; fields: Field[]; pairs: Pair[]; newColumns?: boolean; mapped?: Pair[];
  findOnly?: (pair: Pair) => void; onChange: (pairs: Pair[]) => void;
}) {
  const columns = fields.map(f => f.column);
  return <div className="@container space-y-1">
    {pairs.map((pair, i) => {
      const field = fields.find(f => sameColumn(f.column, pair.column));
      const available = columns.filter(c => !pairs.some(p => p !== pair && sameColumn(p.column, c)));
      const update = (patch: Partial<Pair>) => onChange(replace(pairs, i, { ...pair, ...patch }));
      return <div key={i} className={cn(mappingStyles.destinationRow,
        "grid-cols-[minmax(0,1fr)_auto] items-start @md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]")}>
        <div className="min-w-0">
          <ValueEditor value={pair.value} field={field} untyped={newColumns} onChange={value => {
            const next = replace(pairs, i, { ...pair, value });
            onChange(pair.column.name || newColumns ? next : matchByName(next, columns));
          }} />
        </div>
        <div className="col-start-1 row-start-2 min-w-0 @md:col-start-2 @md:row-start-1">
          {newColumns ? <Input className="h-8" aria-label={tr("connect-setup-column-name")} placeholder={tr("connect-setup-column-name")}
            value={pair.column.name} onChange={e => update({ column: named(table, e.target.value) })} />
            : <ColumnChoice label={tr("connect-setup-column")} columns={available} selected={pair.column} onChange={column => {
              const from = mapped?.find(p => sameColumn(p.column, column));
              update({ column, value: !pair.value.kind && from ? from.value : pair.value });
            }} />}
        </div>
        <div className="col-start-2 row-start-1 flex @md:col-start-3">
          {findOnly && <Button variant="ghost" size="icon-sm" title={tr("connect-setup-find-only")}
            aria-label={tr("connect-setup-find-only")} onClick={() => findOnly(pair)}><Search /></Button>}
          <Remove onClick={() => onChange(pairs.filter((_, n) => n !== i))} />
        </div>
      </div>;
    })}
  </div>;
}

export function Matches({ table, find, onChange, childrenOnly, mapped }: {
  table: Table; find: Match[]; onChange: (matches: Match[]) => void; childrenOnly?: boolean; mapped?: Pair[];
}) {
  const { source, conditions } = useValues();
  const fields = useColumns(table);
  function fresh(): Pair {
    const pair = emptyPair(table);
    if (childrenOnly) pair.value = { kind: { Fixed: { kind: { Empty: {} } } } };
    return pair;
  }
  return <div className="space-y-2">
    {find.map((match, i) => {
      const update = (patch: Partial<Match>) => onChange(replace(find, i, { ...match, ...patch }));
      return <div key={i} className="space-y-2">
        {i > 0 && <p className="text-center text-xs font-medium">{tr("connect-setup-or")}</p>}
        <Pairs table={table} fields={fields} pairs={match.pairs} mapped={mapped} onChange={pairs => {
          if (pairs.length) update({ pairs });
          else onChange(find.filter((_, n) => n !== i));
        }} />
        <div className="flex flex-wrap items-start gap-2">
          <Add label={tr("connect-setup-and")} onClick={() => update({ pairs: [...match.pairs, fresh()] })} />
          <details className="min-w-0 flex-[1_1_10rem] text-xs" open={match.only_when.length > 0 || undefined}>
            <summary className="cursor-pointer py-2 text-muted-foreground">{tr("connect-setup-only-when")}</summary>
            <Conditions source={source} columns={conditions} conditions={match.only_when} onChange={only_when => update({ only_when })} />
          </details>
        </div>
      </div>;
    })}
    <Add label={tr(find.length ? "connect-setup-alternative" : childrenOnly ? "connect-setup-filter" : "connect-setup-match")}
      onClick={() => onChange([...find, { pairs: [fresh()], only_when: [] }])} />
  </div>;
}
