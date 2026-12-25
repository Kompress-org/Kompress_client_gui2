import { createContext, useContext } from "react";
import { ChevronDown, Ellipsis } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { Input } from "@/shared/ui/input";
import type { Ask, Table, Target, Value } from "../api";
import { CellEditor } from "./CellEditor";
import { Add, Choose, Labeled, Remove, Tick } from "./controls";
import { asSource, blankTable, nextKey, pickSource, replace } from "./editing";
import { Matches } from "./Mapping";
import { SourceChoice, type SourceSection } from "./Sources";
import { TablePicker, type Field } from "./tables";

type Scope = {
  source: Table; conditions: Field[]; sections: SourceSection[]; earlier: Target[];
  asks: Ask[]; editQuestion: (question: Ask) => void;
};
export const Values = createContext<Scope | null>(null);
export const useValues = () => useContext(Values)!;

function ValueMenu({ value, field, onChange }: { value: Value; field?: Field; onChange: (value: Value) => void }) {
  const { asks, earlier } = useValues();
  const k = value.kind;
  const source = !k || asSource(value);
  const title = tr(!k || source ? "connect-setup-other" : "Fixed" in k ? "connect-setup-fixed"
    : "Ask" in k ? "connect-setup-ask" : "Row" in k ? "connect-setup-row" : "First" in k ? "connect-setup-first"
    : "Multiply" in k ? "connect-setup-multiply" : "Divide" in k ? "connect-setup-divide" : "connect-setup-lookup");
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
      <DropdownMenuItem onSelect={() => onChange({ kind: { Ask: {
        key: nextKey("answer", asks), label: field?.column.name ?? "", suggest_next: false,
      } } })}>{tr("connect-setup-ask")}</DropdownMenuItem>
      {asks.map(ask => <DropdownMenuItem key={ask.key} onSelect={() => onChange({ kind: { Ask: ask } })}>
        {tr("connect-setup-reuse", { label: ask.label })}
      </DropdownMenuItem>)}
      <DropdownMenuItem disabled={!earlier.length} onSelect={() => onChange({ kind: { Row: "" } })}>{tr("connect-setup-row")}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onChange({ kind: { First: { values: [left, { kind: null }] } } })}>{tr("connect-setup-first")}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onChange({ kind: { Multiply: { left, right: { kind: null } } } })}>{tr("connect-setup-multiply")}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onChange({ kind: { Divide: { left, right: { kind: null } } } })}>{tr("connect-setup-divide")}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onChange({ kind: { Lookup: { table: blankTable(), find: [] } } })}>{tr("connect-setup-lookup")}</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}

export function ValueEditor({ value, field, number, untyped, onChange }: {
  value: Value; field?: Field; number?: boolean; untyped?: boolean; onChange: (value: Value) => void;
}) {
  const { sections, earlier, editQuestion } = useValues();
  const kind = value.kind;
  const selected = asSource(value);
  const needsColumn = !number && !untyped && !field;
  const menu = <ValueMenu value={value} field={field} onChange={onChange} />;
  if (!kind || selected) return <>
    <div className="flex min-w-0 items-center gap-1">
      <SourceChoice sections={sections} selected={selected} onChange={option => onChange(pickSource(option))} />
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
      <ValueEditor value={operands.left} number onChange={left => set({ ...operands, left })} />
      <span className="block text-center">{"Multiply" in kind ? "×" : "÷"}</span>
      <ValueEditor value={operands.right} number onChange={right => set({ ...operands, right })} />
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
        onChange={suggest_next => editQuestion({ ...kind.Ask, suggest_next })} />
      {!kind.Ask.suggest_next && !needsColumn && <Labeled label={tr("connect-setup-initial")}>
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <CellEditor field={field} number={number} value={kind.Ask.initial} label={tr("connect-setup-initial")}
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
          <ValueEditor value={item} field={field} number={number} untyped={untyped}
            onChange={next => onChange({ kind: { First: { values: replace(kind.First.values, i, next) } } })} />
        </div>
        <Remove onClick={() => onChange({ kind: { First: { values: kind.First.values.filter((_, n) => n !== i) } } })} />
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
