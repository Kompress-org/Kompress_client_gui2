import { ArrowRight, Check, Plus, X } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { CellState, Choice, type Answer, type Question, type ReviewCell, type ReviewTarget, type Target } from "../api";
import { sameColumn } from "../setup/editing";
import type { Field } from "../setup/tables";
import { acceptDifference, chooseTarget, linkRows, selectedRows, typeValue } from "./answers";
import { QuestionInput } from "./QuestionInput";
import { RowSearch } from "./RowSearch";
import { cellText, rowLabel } from "./values";

export function automaticValue(definition: Target, cell: ReviewCell) {
  const kind = definition.pairs.find(p => sameColumn(p.column, cell.column))?.value.kind;
  return kind && ("Row" in kind || "Fixed" in kind || "Today" in kind);
}

export function TargetRows({ profile, definition, targets, main, multiple, answer, change, questions, fields, details, compare }: {
  profile: string; definition: Target; targets: ReviewTarget[]; main: boolean; multiple: boolean; compare: boolean;
  answer: Answer; change: (answer: Answer) => void; questions: Question[]; fields: Field[]; details: boolean;
}) {
  const { table, key } = definition;
  const title = definition.label || table.name;
  const selected = selectedRows(answer, main, targets);
  const candidates = new Map(targets.flatMap(item => item.candidates).map(item => [item.row, item.display]));
  for (const id of selected) candidates.delete(id);
  const needsChoice = targets.some(t => t.needs_choice);
  const creating = targets.some(t => !t.row && !t.needs_choice);
  const scope = table.global ? "global" : profile;
  const automatic = compare && definition.can_create;
  function visible(cell: ReviewCell) {
    if (!details && !cell.missing && (cell.state === CellState.Same || compare && automaticValue(definition, cell))) return false;
    if (cell.state !== CellState.New) return true;
    const kind = definition.pairs.find(p => sameColumn(p.column, cell.column))?.value.kind;
    if (kind && "Ask" in kind) return !questions.some(q => q.key === kind.Ask.key);
    if (compare && kind && "First" in kind) return !kind.First.values.some(({ kind }) =>
      kind && "Ask" in kind && questions.some(q => q.key === kind.Ask.key));
    return true;
  }
  const shown = targets.map(target => ({ ...target, cells: target.cells.filter(visible) }));
  if (automatic && !shown.some(t => t.cells.length)) return null;

  function link(rows: number[]) {
    change(linkRows({ ...answer, choice: Choice.Link }, key, rows));
  }

  function pick(id: number) {
    if (!main || compare) change(chooseTarget(answer, key, id));
    else if (!multiple) link([id]);
    else if (!selected.includes(id)) link([...selected, id]);
  }

  return <section className="min-w-0 space-y-1.5" aria-label={title}>
    {automatic ? <h4 className="font-medium">{title}</h4> : <div
      className="flex flex-wrap items-center gap-x-3 gap-y-1" data-missing={needsChoice ? "choice" : undefined}>
      {(!main || compare) && <h4 className="font-medium">{title}</h4>}
      {needsChoice && <strong className="font-semibold">{tr("connect-review-pick")}</strong>}
      {!multiple && selected.length === 1 && <span className="flex min-w-0 items-center gap-1.5">
        <Check className="size-4 shrink-0 text-muted-foreground" />
        <bdi>{rowLabel(targets[0].display, selected[0])}</bdi>
      </span>}
      {creating && !main && <span className="text-muted-foreground">{tr("connect-review-new-row")}</span>}
      <RowSearch profile={scope} table={table.name} title={title} selected={!!selected.length || creating}
        add={multiple && selected.length > 0} pick={pick} />
      {!main && definition.can_create && !creating && <Button variant="outline" size="sm"
        className="h-auto min-h-8 max-w-full whitespace-normal" onClick={() => change(chooseTarget(answer, key, "create"))}>
        <Plus />{tr("connect-review-new-row")}
      </Button>}
    </div>}
    {!automatic && candidates.size > 0 && <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">{tr("connect-review-suggestions")}</span>
      {Array.from(candidates, ([id, display]) => <Button key={id} size="sm" variant="outline"
        className="h-auto min-h-8 max-w-full whitespace-normal text-left" onClick={() => pick(id)}>
        {multiple && <Plus />}<bdi>{rowLabel(display, id)}</bdi>
      </Button>)}
    </div>}
    {shown.map(target => <div key={target.row} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 empty:hidden">
      {target.row > 0 && (multiple || selected.length > 1) && <div className="flex min-w-0 items-center gap-2">
        <bdi className="font-medium">{rowLabel(target.display, target.row)}</bdi>
        {multiple && <Button size="icon-xs" variant="ghost" aria-label={tr("connect-review-remove", { row: rowLabel(target.display, target.row) })}
          onClick={() => link(selected.filter(id => id !== target.row))}><X /></Button>}
      </div>}
      {target.cells.map(cell => {
        const { column, state, missing } = cell;
        if (state === CellState.New && !(compare && automaticValue(definition, cell))) {
          const field = fields.find(f => sameColumn(f.column, column));
          if (field?.type && !field.link) {
            const input = answer.typed?.find(t => t.target === key && t.column === column.id);
            return <div key={column.id} className="min-w-0 basis-40 grow">
              <QuestionInput profile={scope} field={field} input={input?.value} display={cell.after_display}
                question={{ label: column.name, value: cell.after, field_type: field.type, missing }}
                onChange={value => change(typeValue(answer, key, column.id, value))} />
              <Rounded cell={cell} />
            </div>;
          }
        }
        return <ColumnValue key={column.id} cell={cell}
          onAccept={checked => change(acceptDifference(answer, { target: key, row: target.row, column: column.id, after: cell.after }, checked))} />;
      })}
    </div>)}
  </section>;
}

function ColumnValue({ cell, onAccept }: { cell: ReviewCell; onAccept: (checked: boolean) => void }) {
  const before = cellText(cell.before, cell.before_display) || tr("connect-review-blank");
  const after = cellText(cell.after, cell.after_display) || tr("connect-review-blank");
  return <div className="flex min-w-0 flex-wrap items-center gap-x-2 py-0.5 tabular-nums"
    tabIndex={cell.missing ? -1 : undefined} data-missing={cell.missing ? "column" : undefined}>
    <span className="text-muted-foreground">{cell.column.name}</span>
    {cell.missing && <strong className="font-semibold">{tr("connect-review-missing")}</strong>}
    {cell.state === CellState.Different ? <label className="flex min-w-0 cursor-pointer items-start gap-2">
      <Checkbox className="mt-1" checked={cell.accepted} onCheckedChange={value => onAccept(value === true)}
        aria-label={tr("connect-review-replace", { column: cell.column.name })} />
      <span className="flex min-w-0 flex-wrap items-center gap-x-2">
        <bdi className="text-muted-foreground">{before}</bdi>
        <span className="inline-flex min-w-0 items-center gap-2"><ArrowRight className="size-4 shrink-0" aria-hidden /><bdi className="font-medium">{after}</bdi></span>
      </span>
    </label> : cell.state === CellState.Shared ? <span className="text-muted-foreground">
      {tr("connect-review-shared", { part: before, total: after })}
    </span> : <>
      <bdi className={cell.state === CellState.Same ? "text-muted-foreground" : "font-medium"}>{after}</bdi>
      {cell.state === CellState.Filled && <span className="text-muted-foreground">{tr("connect-review-new")}</span>}
    </>}
    <Rounded cell={cell} />
  </div>;
}

function Rounded({ cell: { unrounded } }: { cell: ReviewCell }) {
  const value = cellText(unrounded);
  return value && <span className="text-xs text-warning-text">{tr("connect-review-rounded", { value })}</span>;
}
