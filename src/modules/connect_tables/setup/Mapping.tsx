import { useState } from "react";
import { ArrowRight, ChevronDown, Search } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { translate as tr } from "@/i18n";
import { Input } from "@/shared/ui/input";
import { mappingStyles } from "@/shared/utils/mappingStyles";
import { useMatchRemoval } from "./useMatchRemoval";
import { cn } from "@/shared/utils/utils";
import type { Column, Condition, Match, Pair, Table, Target, Value } from "../api";
import { cellText } from "../review/values";
import { Add, ColumnChoice, Conditions, Remove } from "./controls";
import { emptyPair, fixedPair, matchByName, named, replace, sameColumn } from "./editing";
import { isQuantity, useColumns, type Field } from "./tables";
import { ValueEditor, useValues } from "./ValueEditor";

export function describeConditions(conditions: Condition[]) {
  return conditions.map(({ column, values, filled }) => `${column.name} ${filled ? tr("connect-setup-filled")
    : `${tr("connect-setup-is")} ${values.join(` ${tr("connect-setup-or")} `)}`}`).join(" + ");
}

export function describeMatches(find: Match[], rows: Target[]): string {
  return find.map(({ pairs, only_when }) => pairs.map(p => `${p.column.name} = ${describe(p.value, rows, true)}`).join(" + ")
    + (only_when.length ? ` (${describeConditions(only_when)})` : "")).join(` ${tr("connect-setup-or")} `);
}

// `full` adds the tables, rules and conditions, which the editor shows once a value is opened.
export function describe({ kind, only_when }: Value, earlier: Target[], full = false): string {
  const name = (column: Column) => full ? `${column.name} · ${column.table.name}` : column.name;
  const rules = (find: Match[]) => full && find.length ? ` (${describeMatches(find, earlier)})` : "";
  if (full && only_when?.length) return `${describe({ kind }, earlier, full)} (${describeConditions(only_when)})`;
  if (!kind) return tr("connect-setup-source-column");
  if ("Source" in kind) return name(kind.Source);
  if ("Child" in kind) return name(kind.Child.column) + rules(kind.Child.find);
  if ("Fixed" in kind) {
    const fixed = kind.Fixed.kind;
    const label = cellText(kind.Fixed) || tr("connect-setup-fixed");
    return full && fixed && "Link" in fixed ? `${label} #${fixed.Link.id}` : label;
  }
  if ("Today" in kind) return tr("connect-setup-today");
  if ("ThisRecord" in kind) return tr("connect-setup-this-record");
  if ("SourceRecord" in kind) return tr("connect-setup-source-record");
  if ("Share" in kind) return tr("connect-setup-share-description", { amount: kind.Share.amount.name, by: kind.Share.by.name });
  if ("Remaining" in kind) {
    const { amount, used_amount } = kind.Remaining;
    return amount.name && used_amount.name ? tr("connect-setup-remaining-description", {
      amount: amount.name, table: used_amount.table.name, used: used_amount.name,
    }) : tr("connect-setup-remaining");
  }
  if ("Ask" in kind) return kind.Ask.label || tr("connect-setup-ask");
  if ("Lookup" in kind) return (kind.Lookup.table.name || tr("connect-setup-lookup")) + rules(kind.Lookup.find);
  if ("Row" in kind) {
    const row = earlier.find(row => row.key === kind.Row);
    return row?.label || row?.table.name || tr("connect-setup-choose-row");
  }
  if ("Reduced" in kind) return `(${name(kind.Reduced.amount)} − ${kind.Reduced.label})${rules(kind.Reduced.find)}`;
  if ("First" in kind) return kind.First.values.map(v => describe(v, earlier, full)).join(` ${tr("connect-setup-or")} `);
  const { left, right } = "Multiply" in kind ? kind.Multiply : kind.Divide;
  return `(${describe(left, earlier, full)} ${"Multiply" in kind ? "×" : "÷"} ${describe(right, earlier, full)})`;
}

export function Pairs({ table, fields, pairs, newColumns, mapped, fixedOnly, allowRemaining, findOnly, onChange }: {
  table: Table; fields: Field[]; pairs: Pair[]; newColumns?: boolean; mapped?: Pair[]; fixedOnly?: boolean;
  allowRemaining?: boolean; findOnly?: (pair: Pair) => void; onChange: (pairs: Pair[]) => void;
}) {
  const { earlier, readOnly } = useValues();
  const [expanded, setExpanded] = useState<number>();
  const columns = fields.map(f => f.column);
  return <div className="@container space-y-1">
    {pairs.map((pair, i) => {
      const field = fields.find(f => sameColumn(f.column, pair.column));
      const { kind, only_when } = pair.value;
      const remaining = kind && "Remaining" in kind;
      const destinations = remaining ? fields.filter(isQuantity).map(f => f.column) : columns;
      const available = destinations.filter(c => !pairs.some(p => p !== pair && sameColumn(p.column, c)));
      const update = (patch: Partial<Pair>) => onChange(replace(pairs, i, { ...pair, ...patch }));
      const complex = !fixedOnly && (!!only_when?.length || !!kind && !("Source" in kind));
      const open = readOnly || expanded === i;
      const editor = <ValueEditor value={pair.value} field={field} untyped={newColumns} fixedOnly={fixedOnly}
        allowRemaining={allowRemaining && !only_when?.length && !!field && isQuantity(field)} onChange={value => {
          setExpanded(i);
          const next = replace(pairs, i, { ...pair, value });
          onChange(pair.column.name || newColumns ? next : matchByName(next, columns));
        }} />;
      return <div key={i} className={cn(mappingStyles.destinationRow,
        "grid-cols-[minmax(0,1fr)_auto] items-start @md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto]")}>
        <div className="min-w-0">
          {complex ? <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setExpanded(open ? undefined : i)}
            className="h-auto min-h-8 w-full justify-between px-1 text-left font-normal whitespace-normal">
            <span>{describe(pair.value, earlier)}
              {!!only_when?.length && <span className="block text-xs text-muted-foreground">{tr("connect-setup-value-only-when")}</span>}
            </span>
            <ChevronDown className={open ? "rotate-180" : ""} />
          </Button> : editor}
        </div>
        <ArrowRight className="mt-2 hidden size-4 text-muted-foreground @md:block" />
        <div className="col-start-1 row-start-2 min-w-0 @md:col-start-3 @md:row-start-1">
          {newColumns ? <Input className="h-8" aria-label={tr("connect-setup-column-name")} placeholder={tr("connect-setup-column-name")}
            value={pair.column.name} onChange={e => update({ column: named(table, e.target.value) })} />
            : <ColumnChoice label={tr("connect-setup-column")} columns={available} selected={pair.column} onChange={column => {
              const from = mapped?.find(p => sameColumn(p.column, column) && !(p.value.kind && "Remaining" in p.value.kind));
              update({ column, value: !pair.value.kind && from ? from.value : pair.value });
            }} />}
        </div>
        <div className="col-start-2 row-start-1 flex @md:col-start-4">
          {findOnly && !remaining && <Button variant="ghost" size="icon-sm" title={tr("connect-setup-find-only")}
            aria-label={tr("connect-setup-find-only")} onClick={() => findOnly(pair)}><Search /></Button>}
          <Remove onClick={() => {
            setExpanded(undefined);
            onChange(pairs.filter((_, n) => n !== i));
          }} />
        </div>
        {complex && open && <div className="col-span-full min-w-0 space-y-2 border-t py-2">{editor}</div>}
      </div>;
    })}
  </div>;
}

export function Matches({ table, find, onChange, childrenOnly, mapped }: {
  table: Table; find: Match[]; onChange: (matches: Match[]) => void; childrenOnly?: boolean; mapped?: Pair[];
}) {
  const { source, conditions } = useValues();
  const fields = useColumns(table);
  const removeRule = useMatchRemoval(table, find, onChange);
  function fresh(): Pair {
    return childrenOnly ? fixedPair(table) : emptyPair(table);
  }
  return <div className="space-y-2">
    {find.map((match, i) => {
      const update = (patch: Partial<Match>) => onChange(replace(find, i, { ...match, ...patch }));
      return <div key={i} className="space-y-2">
        {i > 0 && <p className="text-center text-xs font-medium">{tr("connect-setup-or")}</p>}
        <Pairs table={table} fields={fields} pairs={match.pairs} mapped={mapped} onChange={pairs => {
          if (pairs.length) update({ pairs });
          else removeRule(i);
        }} />
        <div className="flex flex-wrap items-start gap-2">
          <Add label={tr("connect-setup-and")} onClick={() => update({ pairs: [...match.pairs, fresh()] })} />
          {match.pairs.length > 1 && <Button variant="ghost" size="sm" className="h-auto min-h-8 max-w-full whitespace-normal"
            onClick={() => removeRule(i)}>{tr("connect-setup-remove-rule")}</Button>}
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
