import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { hasId } from "@/shared/utils/int64";
import type { Column, Remember, Target } from "../api";
import { Add, Choose, ColumnChoice, Labeled, Remove } from "./controls";
import { blankTable, emptyPair, memoryTable, named, replace } from "./editing";
import { Pairs } from "./Mapping";
import { TablePicker, useColumns } from "./tables";
import { useValues } from "./ValueEditor";

export function RememberEditor({ target, memory, canLeaveOut, onChange }: {
  target: Target; memory: Remember; canLeaveOut: boolean; onChange: (memory: Remember) => void;
}) {
  const { table, keys, row, inputs } = memory;
  const existing = hasId(table.id);
  const { asks } = useValues();
  const fields = useColumns(existing ? table : null).filter(f => !f.readOnly);
  const update = (patch: Partial<Remember>) => onChange({ ...memory, ...patch });
  function columnPicker(label: string, value: Column, change: (column: Column) => void, link?: string) {
    return existing ? <ColumnChoice label={label} selected={value} onChange={change}
      columns={fields.filter(f => !link || f.link === link).map(f => f.column)} />
      : <Input aria-label={label} className="h-8" placeholder={tr("connect-setup-column-name")}
        value={value.name} onChange={e => change(named(table, e.target.value))} />;
  }

  return <section className="space-y-3">
    <p className="text-sm text-muted-foreground">{tr("connect-setup-memory-help")} {canLeaveOut && tr("connect-setup-empty-omits")}</p>
    <div className="grid gap-3 @4xl:grid-cols-2">
      {existing ? <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-[1_1_10rem]">
          <Labeled label={tr("connect-setup-memory-table")}>
            <TablePicker own label={tr("connect-setup-memory-table")} table={table} onPick={next => onChange(memoryTable(target, next, false))} />
          </Labeled>
        </div>
        <Button size="sm" variant="outline" className="h-auto min-h-8 max-w-full whitespace-normal" onClick={() => onChange(memoryTable(target, blankTable(), true))}>
          {tr("connect-setup-new-table")}
        </Button>
      </div> : <>
        <Labeled label={tr("connect-setup-new-table")}>
          <Input aria-label={tr("connect-setup-new-table")} value={table.name}
            onChange={e => onChange(memoryTable(target, { ...table, name: e.target.value }, true))} />
        </Labeled>
        <Labeled label={tr("connect-setup-existing-table")}>
          <TablePicker own label={tr("connect-setup-existing-table")} table={blankTable()} onPick={next => onChange(memoryTable(target, next, false))} />
        </Labeled>
      </>}
    </div>
    <Labeled label={tr("connect-setup-remember-by")}>
      <Pairs table={table} fields={fields} pairs={keys} newColumns={!existing} onChange={keys => update({ keys })} />
    </Labeled>
    <Add label={tr("connect-setup-add-column")} onClick={() => update({ keys: [...keys, emptyPair(table)] })} />
    <Labeled label={tr("connect-setup-chosen-row", { table: target.table.name })}>
      {columnPicker(tr("connect-setup-column"), row, row => update({ row }), target.table.name)}
    </Labeled>
    {!!(asks.length || inputs.length) && <Labeled label={tr("connect-setup-keep-answers")}>
      {inputs.map((input, i) => <div key={i} className="flex flex-wrap items-center gap-1">
        <div className="min-w-0 flex-[1_1_9rem]">
          <Choose label={tr("connect-setup-question")} text={ask => ask.label} options={asks}
            selected={asks.find(ask => ask.key === input.ask)}
            onChange={ask => update({ inputs: replace(inputs, i, { ...input, ask: ask.key }) })} />
        </div>
        <div className="min-w-0 flex-[1_1_9rem]">
          {columnPicker(tr("connect-setup-column"), input.column, column => update({ inputs: replace(inputs, i, { ...input, column }) }))}
        </div>
        <Remove onClick={() => update({ inputs: inputs.filter((_, n) => n !== i) })} />
      </div>)}
      {asks.some(ask => !inputs.some(input => input.ask === ask.key)) && <div>
        <Add label={tr("connect-setup-add-answer")} onClick={() => {
          const question = asks.find(ask => !inputs.some(input => input.ask === ask.key))!;
          update({ inputs: [...inputs, { ask: question.key, column: named(table, existing ? "" : question.label) }] });
        }} />
      </div>}
    </Labeled>}
  </section>;
}
