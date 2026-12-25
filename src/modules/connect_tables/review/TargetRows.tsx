import { useState } from "react";
import { ArrowRight, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { translate as tr } from "@/i18n";
import { RecordPickDialog } from "@/records/components/RecordPickDialog";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { CellState, Choice, type Answer, type ReviewCell, type ReviewTarget, type Target } from "../api";
import { acceptDifference, chooseTarget } from "./answers";
import { cellText, rowLabel } from "./values";

export function TargetRows({ profile, definition, targets, main, multiple, answer, change }: {
  profile: string; definition: Target; targets: ReviewTarget[]; main: boolean; multiple: boolean;
  answer: Answer; change: (answer: Answer) => void;
}) {
  const [picking, setPicking] = useState(false);
  const { table, key } = definition;
  const title = definition.label || table.name;
  const selected = main && answer.choice === Choice.Link ? answer.main_rows
    : targets.filter(item => item.row > 0).map(item => item.row);
  const candidates = new Map(targets.flatMap(item => item.candidates).map(item => [item.row, item.display]));
  for (const id of selected) candidates.delete(id);

  function link(main_rows: number[]) {
    const accepted = answer.accepted.filter(item => item.target !== key || main_rows.includes(item.row));
    change({ ...answer, choice: Choice.Link, main_rows, accepted });
  }

  function pick(id: number) {
    if (!Number.isSafeInteger(id) || id < 1) return toast.error(tr("msg-cannot-open-the-selected-record"));
    if (!main) change(chooseTarget(answer, key, id));
    else if (!multiple) link([id]);
    else if (!selected.includes(id)) link([...selected, id]);
  }

  return <section className="min-w-0 space-y-2 border-t pt-3">
    <div className="flex flex-wrap items-center gap-2">
      <h5 className="mr-auto font-semibold">{title}</h5>
      {!main && definition.can_create && <Button variant="outline" size="sm" onClick={() => change(chooseTarget(answer, key, "create"))}>
        <Plus />{tr("connect-review-create")}
      </Button>}
      <Button variant="outline" size="sm" onClick={() => setPicking(true)}>
        <Search />{tr(multiple && selected.length ? "connect-review-add-row" : "connect-review-search")}
      </Button>
    </div>
    {targets.some(item => item.needs_choice) && <p className="text-warning-text">{tr("connect-review-pick")}</p>}
    {candidates.size > 0 && <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">{tr("connect-review-suggestions")}</span>
      {Array.from(candidates, ([id, display]) => <Button key={id} size="sm" variant="outline"
        className="h-auto min-h-8 max-w-full whitespace-normal text-left" onClick={() => pick(id)}>
        {multiple && <Plus />}<bdi>{rowLabel(display, id)}</bdi>
      </Button>)}
    </div>}
    {targets.map(target => <div key={target.row} className="min-w-0 space-y-1">
      {target.row > 0 ? <div className="flex items-center justify-between gap-2">
        <strong className="min-w-0 font-medium"><bdi>{rowLabel(target.display, target.row)}</bdi></strong>
        {multiple && <Button size="icon-xs" variant="ghost" aria-label={tr("connect-review-remove", { row: rowLabel(target.display, target.row) })}
          onClick={() => link(selected.filter(id => id !== target.row))}><X /></Button>}
      </div> : !target.needs_choice && <Badge variant="secondary">{tr("connect-review-new-row")}</Badge>}
      {target.cells.map(cell => <ColumnValue key={cell.column.id} cell={cell}
        onAccept={checked => change(acceptDifference(answer, { target: key, row: target.row, column: cell.column.id }, checked))} />)}
    </div>)}
    {picking && <RecordPickDialog open onOpenChange={setPicking} profile={table.global ? "global" : profile}
      fieldName={title} targetTable={table.name} onChoose={id => pick(Number(id))} />}
  </section>;
}

function ColumnValue({ cell, onAccept }: { cell: ReviewCell; onAccept: (checked: boolean) => void }) {
  const before = cellText(cell.before, cell.before_display) || tr("connect-review-blank");
  const after = cellText(cell.after, cell.after_display) || tr("connect-review-blank");
  return <div className="grid min-w-0 items-baseline gap-x-3 py-0.5 @sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
    <span className="text-muted-foreground">{cell.column.name}</span>
    {cell.state === CellState.Different ? <label className="flex min-w-0 cursor-pointer items-start gap-2">
      <Checkbox className="mt-0.5" checked={cell.accepted} onCheckedChange={value => onAccept(value === true)}
        aria-label={tr("connect-review-replace", { column: cell.column.name })} />
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 tabular-nums">
        <bdi className="text-muted-foreground">{before}</bdi>
        <ArrowRight className="size-4 shrink-0" aria-hidden /><bdi className="font-medium">{after}</bdi>
      </span>
    </label> : cell.state === CellState.Shared ? <span className="text-muted-foreground tabular-nums">
      {tr("connect-review-shared", { part: before, total: after })}
    </span> : <span className={cell.state === CellState.Same ? "text-muted-foreground" : "font-medium"}>
      <bdi className="tabular-nums">{after}</bdi>
      {cell.state === CellState.Filled && <Badge variant="secondary" className="ml-2">{tr("connect-review-new")}</Badge>}
    </span>}
  </div>;
}
