import type { ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { translate as tr } from "@/i18n";
import { temporalInputType } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { mappingStyles } from "@/shared/utils/mappingStyles";
import type { Column, Condition, Table } from "../api";
import type { Field } from "./tables";
import { named, replace, sameColumn, sameTable } from "./editing";

export function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return <div className="grid min-w-0 content-start gap-1">
    <span className="text-sm font-medium">{label}</span>{children}
  </div>;
}

export function Tick({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <label className="flex items-center gap-2 text-sm">
    <Checkbox checked={checked} onCheckedChange={value => onChange(value === true)} />{label}
  </label>;
}

export function Add({ label, onClick }: { label: string; onClick: () => void }) {
  return <Button size="sm" variant="outline" className="h-auto min-h-8 max-w-full whitespace-normal text-left" onClick={onClick}>
    <Plus />{label}
  </Button>;
}

export function Remove({ onClick }: { onClick: () => void }) {
  return <Button size="icon-sm" variant="ghost" aria-label={tr("common-remove")} title={tr("common-remove")} onClick={onClick}><X /></Button>;
}

export function Choose<T>({ label, options, selected, text, onChange, placeholder }: {
  label: string; options: T[]; selected?: T; text: (option: T) => string; onChange: (option: T) => void; placeholder?: string;
}) {
  const index = selected === undefined ? -1 : options.indexOf(selected);
  return <Select value={index < 0 ? "" : String(index)} onValueChange={key => { if (key) onChange(options[Number(key)]); }}>
    <SelectTrigger size="sm" aria-label={label} className={`${mappingStyles.select} w-full min-w-0 [&_span]:truncate`}>
      <SelectValue placeholder={placeholder || label} />
    </SelectTrigger>
    <SelectContent className="max-w-[calc(100vw-2rem)]">
      {options.map((option, i) => <SelectItem key={i} value={String(i)}>{text(option)}</SelectItem>)}
    </SelectContent>
  </Select>;
}

export function ColumnChoice({ label, columns, selected, onChange, qualified }: {
  label: string; columns: Column[]; selected?: Column | null; onChange: (column: Column) => void; qualified?: boolean;
}) {
  const text = (column: Column) => qualified ? `${column.table.name} · ${column.name}` : column.name;
  return <Choose label={label} options={columns} text={text} selected={selected && columns.find(c => sameColumn(c, selected)) || undefined}
    placeholder={selected?.name ? text(selected) : undefined} onChange={onChange} />;
}

export function Conditions({ source, columns, conditions, onChange }: {
  source: Table; columns: Field[]; conditions: Condition[]; onChange: (conditions: Condition[]) => void;
}) {
  const qualified = columns.some(f => !sameTable(f.column.table, source));
  return <div className="space-y-2">
    {conditions.map((condition, i) => {
      const field = columns.find(f => sameColumn(f.column, condition.column));
      const update = (patch: Partial<Condition>) => onChange(replace(conditions, i, { ...condition, ...patch }));
      return <div key={i} className="flex flex-wrap items-start gap-2 rounded-md border p-2">
        <div className="min-w-0 flex-[1_1_10rem]">
          <ColumnChoice label={tr("connect-setup-column")} columns={columns.map(f => f.column)} selected={condition.column} qualified={qualified}
            onChange={column => {
              const next = columns.find(f => sameColumn(f.column, column));
              update({ column, values: condition.filled || next?.enumOptions ? [] : field?.enumOptions ? [""] : condition.values });
            }} />
        </div>
        <Tick label={tr("connect-setup-filled")} checked={!!condition.filled}
          onChange={filled => update({ filled, values: filled || field?.enumOptions ? [] : [""] })} />
        {condition.filled ? null : field?.enumOptions ? <div className="flex min-h-8 flex-[2_1_12rem] flex-wrap items-center gap-3">
          {field.enumOptions.map(option => <Tick key={option} label={option} checked={condition.values.includes(option)}
            onChange={checked => update({ values: checked ? [...condition.values, option] : condition.values.filter(v => v !== option) })} />)}
        </div> : <div className="min-w-0 flex-[2_1_12rem] space-y-1">
          {condition.values.map((value, j) => <div key={j} className="flex items-center gap-1">
            <span className="text-xs">{tr(j ? "connect-setup-or" : "connect-setup-is")}</span>
            <Input className="h-8" aria-label={tr("connect-setup-allowed")} type={temporalInputType(field?.type ?? "")} value={value}
              onChange={e => update({ values: replace(condition.values, j, e.target.value) })} />
            {condition.values.length > 1 && <Remove onClick={() => update({ values: condition.values.filter((_, n) => n !== j) })} />}
          </div>)}
          <Button size="xs" variant="ghost" onClick={() => update({ values: [...condition.values, ""] })}>
            <Plus />{tr("connect-setup-or")}
          </Button>
        </div>}
        <Remove onClick={() => onChange(conditions.filter((_, n) => n !== i))} />
      </div>;
    })}
    <Add label={tr("connect-setup-condition")} onClick={() => onChange([...conditions, { column: named(source), values: [""] }])} />
  </div>;
}
