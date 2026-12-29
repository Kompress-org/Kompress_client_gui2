import { createContext, useContext } from "react";
import { ChevronDown, Ellipsis } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { Input } from "@/shared/ui/input";
import type { Ask, Reduced, Table, Target, Value } from "../api";
import { CellEditor } from "./CellEditor";
import { Add, Choose, ColumnChoice, Conditions, Labeled, Remove, Tick } from "./controls";
import { asSource, blankTable, named, nextKey, pickSource, replace, sameColumn, sameTable, usageColumns, type SourceSection } from "./editing";
import { Matches } from "./Mapping";
import { RemainingEditor } from "./RemainingEditor";
import { SourceChoice } from "./Sources";
import { CellKind, isQuantity, TablePicker, useColumns, type Field } from "./tables";

type Scope = {
  readOnly: boolean; linkedRows: boolean;
  source: Table; current: Table; target: Table; conditions: Field[]; sections: SourceSection[]; earlier: Target[];
  asks: Ask[]; editQuestion: (question: Ask) => void;
};
export const Values = createContext<Scope | null>(null);
export const useValues = () => useContext(Values)!;

type Props = {
  value: Value; field?: Field; number?: boolean; divisor?: boolean; untyped?: boolean; fixedOnly?: boolean;
  // A question cannot start from another question.
  starting?: boolean; allowRemaining?: boolean; onChange: (value: Value) => void;
};

function ValueMenu({ value, field, untyped, starting, allowRemaining, onChange, divide }: Props & { divide?: () => void }) {
  const { asks, earlier, current, source: record, conditions } = useValues();
  const k = value.kind;
  const source = !k || asSource(value);
  const title = tr(!k || source ? "connect-setup-other" : "Fixed" in k ? "connect-setup-fixed"
    : "Today" in k ? "connect-setup-today"
    : "ThisRecord" in k ? "connect-setup-this-record"
    : "SourceRecord" in k ? "connect-setup-source-record" : "Share" in k ? "connect-setup-share"
    : "Remaining" in k ? "connect-setup-remaining"
    : "Ask" in k ? "connect-setup-ask" : "Row" in k ? "connect-setup-row" : "First" in k ? "connect-setup-first"
    : "Multiply" in k ? "connect-setup-multiply" : "Divide" in k ? "connect-setup-divide"
    : "Reduced" in k ? "connect-setup-reduced" : "connect-setup-lookup");
  const left = source ? value : { kind: null };
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button size={source ? "icon-sm" : "sm"} variant="ghost" title={title} aria-label={title} className="max-w-full">
        {source ? <Ellipsis /> : <><span className="truncate">{title}</span><ChevronDown /></>}
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="max-w-[calc(100vw-2rem)]">
      {!source && <DropdownMenuItem onSelect={() => onChange({ kind: null })}>{tr("connect-setup-source-column")}</DropdownMenuItem>}
      <DropdownMenuItem onSelect={() => onChange({ kind: { Fixed: { kind: { Empty: {} } } } })}>{tr("connect-setup-fixed")}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onChange({ kind: { Today: {} } })}>{tr("connect-setup-today")}</DropdownMenuItem>
      {(untyped || field?.link?.toLowerCase() === current.name.toLowerCase()) && <DropdownMenuItem onSelect={() => onChange({ kind: { ThisRecord: {} } })}>
        {tr("connect-setup-this-record")}
      </DropdownMenuItem>}
      {!sameTable(record, current) && (untyped || field?.link?.toLowerCase() === record.name.toLowerCase()) &&
        <DropdownMenuItem onSelect={() => onChange({ kind: { SourceRecord: {} } })}>
          {tr("connect-setup-source-record")}
        </DropdownMenuItem>}
      {divide && <DropdownMenuItem onSelect={divide}>{tr("connect-setup-share")}</DropdownMenuItem>}
      {allowRemaining && <DropdownMenuItem onSelect={() => onChange({ kind: { Remaining: {
        amount: k && "Source" in k && conditions.some(f => isQuantity(f) && sameColumn(f.column, k.Source)) ? k.Source : named(record),
        owner: named(record), item: named(record), ...usageColumns(),
      } } })}>{tr("connect-setup-remaining")}</DropdownMenuItem>}
      {!starting && <DropdownMenuItem onSelect={() => onChange({ kind: { Ask: {
        key: nextKey("answer", asks), label: field?.column.name ?? "", suggest_next: false,
      } } })}>{tr("connect-setup-ask")}</DropdownMenuItem>}
      {!starting && asks.map(ask => <DropdownMenuItem key={ask.key} onSelect={() => onChange({ kind: { Ask: ask } })}>
        {tr("connect-setup-reuse", { label: ask.label })}
      </DropdownMenuItem>)}
      <DropdownMenuItem disabled={!earlier.length} onSelect={() => onChange({ kind: { Row: "" } })}>{tr("connect-setup-row")}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onChange({ kind: { First: { values: [left, { kind: null }] } }, only_when: [] })}>{tr("connect-setup-first")}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onChange({ kind: { Multiply: { left, right: { kind: null } } }, only_when: [] })}>{tr("connect-setup-multiply")}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onChange({ kind: { Divide: { left, right: { kind: null } } }, only_when: [] })}>{tr("connect-setup-divide")}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onChange({ kind: { Reduced: {
        amount: k && "Source" in k && sameTable(k.Source.table, current) ? k.Source : named(blankTable()),
        via: named(blankTable()), column: named(blankTable()), find: [],
        label: tr("connect-setup-discount"),
      } } })}>{tr("connect-setup-reduced")}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onChange({ kind: { Lookup: { table: blankTable(), find: [] } } })}>{tr("connect-setup-lookup")}</DropdownMenuItem>
      {k && !("Remaining" in k) && !value.only_when?.length && <DropdownMenuItem
        onSelect={() => onChange({ ...value, only_when: [{ column: named(record), values: [""] }] })}>
        {tr("connect-setup-value-only-when")}
      </DropdownMenuItem>}
    </DropdownMenuContent>
  </DropdownMenu>;
}

export function ValueEditor(props: Props) {
  const { source, conditions } = useValues();
  const { value, onChange } = props;
  const only_when = value.only_when ?? [];
  // Conditions stay with the place until they are removed or move into a calculation.
  return <>
    <ValueKind {...props} onChange={next => onChange(only_when.length && !next.only_when ? { ...next, only_when } : next)} />
    {only_when.length > 0 && <div className="mt-1 space-y-1 text-xs">
      <p className="text-muted-foreground">{tr("connect-setup-value-only-when")}</p>
      <Conditions source={source} columns={conditions} conditions={only_when}
        onChange={only_when => onChange({ ...value, only_when })} />
    </div>}
  </>;
}

function ValueKind({ value, field, number, divisor, untyped, starting, fixedOnly, allowRemaining, onChange }: Props) {
  const { sections, earlier, target, editQuestion, conditions, source, current, linkedRows } = useValues();
  const kind = value.kind;
  const selected = asSource(value);
  const needsColumn = !number && !untyped && !field;
  const suggestion = kind && "Ask" in kind ? earlier.find(row => row.key === kind.Ask.suggest_from) : undefined;
  const nextNumber = kind && "Ask" in kind && kind.Ask.suggest_next;
  const suggestionFields = useColumns(suggestion && nextNumber ? target : suggestion?.table);
  const money = linkedRows && !divisor && !fixedOnly && (!field || field.kind === CellKind.Money)
    ? conditions.filter(f => f.kind === CellKind.Money && (!field?.currency || !f.currency || field.currency === f.currency)) : [];
  const weights = money.filter(f => sameTable(f.column.table, current));
  const fits = (amount: Field, by: Field) => !amount.currency || !by.currency || amount.currency === by.currency;
  const amounts = money.filter(f => sameTable(f.column.table, source) && weights.some(by => fits(f, by)));
  const picked = kind && "Source" in kind && amounts.find(f => sameColumn(f.column, kind.Source));
  const divide = amounts.length ? () => onChange({ kind: { Share: {
    amount: picked ? picked.column : named(source), by: named(current),
  } } }) : undefined;
  const menu = !fixedOnly && <ValueMenu value={value} field={field} divide={divide} untyped={untyped} starting={starting}
    allowRemaining={allowRemaining} onChange={onChange} />;
  if (!kind || selected) return <>
    <div className="flex min-w-0 items-center gap-1">
      <SourceChoice sections={sections} selected={selected} onChange={option => onChange(pickSource(option))} />
      {picked && <Button size="sm" variant="link" onClick={divide}>{tr("connect-setup-divide-amount")}</Button>}
      {menu}
    </div>
    {kind && "Child" in kind && <details open={kind.Child.find.length > 0 || undefined} className="text-xs">
      <summary className="cursor-pointer py-1 text-muted-foreground">{tr("connect-setup-child-filter")}</summary>
      <Matches table={kind.Child.via.table} childrenOnly find={kind.Child.find}
        onChange={find => onChange({ kind: { Child: { ...kind.Child, find } } })} />
    </details>}
  </>;

  if ("Multiply" in kind || "Divide" in kind) {
    const operands = "Multiply" in kind ? kind.Multiply : kind.Divide;
    const set = (next: typeof operands) => onChange({ kind: "Multiply" in kind ? { Multiply: next } : { Divide: next } });
    return <div className="min-w-0 space-y-1">
      {menu}
      <ValueEditor value={operands.left} number divisor={divisor} starting={starting} onChange={left => set({ ...operands, left })} />
      <span className="block text-center">{"Multiply" in kind ? "×" : "÷"}</span>
      <ValueEditor value={operands.right} number divisor={divisor || "Divide" in kind} starting={starting} onChange={right => set({ ...operands, right })} />
    </div>;
  }

  if ("Remaining" in kind) return <>
    {menu}
    <RemainingEditor value={kind.Remaining} source={source} target={target} fields={conditions}
      onChange={Remaining => onChange({ kind: { Remaining } })} />
  </>;

  if ("Share" in kind) {
    const selectedAmount = amounts.find(f => sameColumn(f.column, kind.Share.amount));
    const choices = weights.filter(by => !selectedAmount || fits(selectedAmount, by));
    return <div className="min-w-0 space-y-1">
      {menu}
      <ColumnChoice label={tr("connect-setup-share-amount")} qualified columns={amounts.map(f => f.column)} selected={kind.Share.amount}
        onChange={amount => {
          const next = amounts.find(f => sameColumn(f.column, amount))!;
          const by = weights.find(f => sameColumn(f.column, kind.Share.by) && fits(next, f));
          onChange({ kind: { Share: { amount, by: by?.column ?? named(current) } } });
        }} />
      <ColumnChoice label={tr("connect-setup-share-by")} qualified columns={choices.map(f => f.column)} selected={kind.Share.by}
        onChange={by => onChange({ kind: { Share: { ...kind.Share, by } } })} />
    </div>;
  }

  if ("Reduced" in kind) {
    const { amount, via, column, find, label } = kind.Reduced;
    const update = (patch: Partial<Reduced>) => onChange({ kind: { Reduced: { ...kind.Reduced, ...patch } } });
    return <div className="min-w-0 space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-1">
        {menu}
        <Button size="sm" variant="link" className="h-auto max-w-full whitespace-normal"
          onClick={() => onChange({ kind: amount.name ? { Source: amount } : null })}>
          {tr("connect-setup-remove-discount")}
        </Button>
      </div>
      <SourceChoice sections={sections.slice(0, 1)} selected={amount.name ? { column: amount } : undefined}
        onChange={option => update({ amount: option.column })} />
      <span className="block text-center">−</span>
      <SourceChoice sections={sections.filter(section => section.options[0]?.via)} selected={column.name ? { column, via } : undefined}
        onChange={option => option.via && update({ column: option.column, via: option.via,
          find: sameTable(option.via.table, via.table) ? find : [] })} />
      {via.table.name && <Matches table={via.table} childrenOnly find={find} onChange={find => update({ find })} />}
      <Input className="h-8" aria-label={tr("connect-setup-row-name")} placeholder={tr("connect-setup-row-name")} value={label}
        onChange={e => update({ label: e.target.value })} />
    </div>;
  }

  return <div className="min-w-0 space-y-1 text-sm">
    {menu}
    {needsColumn && ("Fixed" in kind || "Ask" in kind) && <p className="text-xs text-muted-foreground">{tr("connect-setup-column")}</p>}
    {"Fixed" in kind && !needsColumn && <CellEditor field={field} number={number} label={tr("connect-setup-fixed")} value={kind.Fixed}
      onChange={cell => onChange({ kind: { Fixed: cell ?? { kind: { Empty: {} } } } })} />}
    {"Ask" in kind && <>
      <Input className="h-8" aria-label={tr("connect-setup-question")} placeholder={tr("connect-setup-question")}
        value={kind.Ask.label} onChange={e => editQuestion({ ...kind.Ask, label: e.target.value })} />
      <Tick label={tr("connect-setup-next")} checked={kind.Ask.suggest_next}
        onChange={suggest_next => editQuestion({ ...kind.Ask, suggest_next, suggest_column: null })} />
      {!kind.Ask.initial && (!!earlier.length || kind.Ask.suggest_from) && <div className="flex items-center gap-1">
        <Choose label={tr("connect-setup-suggest-from")} options={earlier} selected={suggestion}
          text={row => row.label || row.table.name} placeholder={kind.Ask.suggest_from}
          onChange={row => editQuestion({ ...kind.Ask, suggest_from: row.key, suggest_column: null })} />
        {suggestion && <ColumnChoice label={tr("connect-setup-column")} selected={kind.Ask.suggest_column}
          columns={suggestionFields.filter(f => !nextNumber || f.link === suggestion.table.name).map(f => f.column)}
          onChange={suggest_column => editQuestion({ ...kind.Ask, suggest_column })} />}
        {kind.Ask.suggest_from && <Remove onClick={() => editQuestion({ ...kind.Ask, suggest_from: "", suggest_column: null })} />}
      </div>}
      {!kind.Ask.suggest_next && !kind.Ask.suggest_from && !needsColumn && <Labeled label={tr("connect-setup-initial")}>
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <ValueEditor value={kind.Ask.initial ?? { kind: null }} field={field} number={number} divisor={divisor} starting
              onChange={initial => editQuestion({ ...kind.Ask, initial })} />
          </div>
          {kind.Ask.initial && <Remove onClick={() => editQuestion({ ...kind.Ask, initial: null })} />}
        </div>
      </Labeled>}
    </>}
    {"Row" in kind && <Choose label={tr("connect-setup-choose-row")} options={earlier}
      selected={earlier.find(row => row.key === kind.Row)} text={row => row.label || row.table.name}
      onChange={row => onChange({ kind: { Row: row.key } })} />}
    {"First" in kind && <>
      {kind.First.values.map((item, i) => <div key={i} className="flex items-start">
        <div className="min-w-0 flex-1">
          <ValueEditor value={item} field={field} number={number} divisor={divisor} untyped={untyped} starting={starting}
            onChange={next => onChange({ kind: { First: { values: replace(kind.First.values, i, next) } } })} />
        </div>
        <Remove onClick={() => {
          const values = kind.First.values.filter((_, n) => n !== i);
          onChange(values.length === 1 ? { ...values[0], only_when: [...(value.only_when ?? []), ...(values[0].only_when ?? [])] }
            : { kind: { First: { values } } });
        }} />
      </div>)}
      <Add label={tr("connect-setup-more-values")}
        onClick={() => onChange({ kind: { First: { values: [...kind.First.values, { kind: null }] } } })} />
    </>}
    {"Lookup" in kind && <>
      <TablePicker label={tr("connect-setup-lookup")} table={kind.Lookup.table}
        onPick={table => onChange({ kind: { Lookup: { table, find: [] } } })} />
      {kind.Lookup.table.name && <Matches table={kind.Lookup.table} find={kind.Lookup.find}
        onChange={find => onChange({ kind: { Lookup: { ...kind.Lookup, find } } })} />}
    </>}
  </div>;
}
