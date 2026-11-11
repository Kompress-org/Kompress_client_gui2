import { canSourceColumn } from "@/lib/sourcedDefinition";
import { SourcedDefinitionEditor } from "./SourcedDefinitionEditor";
import type { LedgerTargetTable, ProjectionLink, ProjectionSourceTable } from "@/lib/linkProjections";
import { LedgerPushTargets } from "@/components/design/LedgerPostingFields";
import type { PointerEvent as ReactPointerEvent } from "react";
import { ArrowDown, ArrowUp, GripVertical, Plus, Save } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PhysicalEntry } from "@/lib/physicalDefinition";
import { uiText } from "@/lib/uiText";

type Props = {
  sourceTables: ProjectionSourceTable[];
  ledgerLinks: ProjectionLink[];
  ledgerTargetTables: LedgerTargetTable[];
  ledgerDates: string[];
  onAddLink: (table: string) => string;
  rows: PhysicalEntry[];
  original: PhysicalEntry[];
  disabled: boolean;
  dirty: boolean;
  draggedKey: string | null;
  dropTarget: { id: string; after: boolean } | null;
  onDrag: (event: ReactPointerEvent<HTMLButtonElement>, key: string) => void;
  onChange: (rows: PhysicalEntry[]) => void;
  onReset: () => void;
  onSave: () => void;
};

export function PhysicalDefinitionEditor({ sourceTables, ledgerLinks, ledgerTargetTables, ledgerDates, onAddLink, rows, original, disabled, dirty, draggedKey, dropTarget, onDrag, onChange, onReset, onSave }: Props) {
  const removed = original.filter((entry) => !rows.some((row) => row.key === entry.key));
  function move(index: number, delta: number) {
    const next = [...rows];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  }
  return (
    <Card data-dirty={dirty ? "true" : undefined}>
      <CardHeader>
        <CardTitle>{tr("physical-order-title")}</CardTitle>
        <CardDescription>{tr("physical-order-hint")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className={uiText.hint}>{tr("physical-companions-hint")}</p>
        {rows.map((row, index) => (
          <div key={row.key} data-reorder-column={row.key}
            className={`relative flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 ${draggedKey === row.key ? "opacity-50" : ""}`}>
            {dropTarget?.id === row.key && draggedKey !== row.key && (
              <div className={`pointer-events-none absolute inset-x-0 h-0.5 bg-primary ${dropTarget.after ? "-bottom-1.5" : "-top-1.5"}`} />
            )}
            <Button type="button" size="icon" variant="ghost" disabled={disabled}
              className="touch-none cursor-grab active:cursor-grabbing"
              title={tr("gui-presentation-drag-column")} aria-label={tr("gui-presentation-drag-column")}
              onPointerDown={(event) => onDrag(event, row.key)}>
              <GripVertical />
            </Button>
            <span className="w-6 text-xs text-muted-foreground">{index + 1}</span>
            <span className="min-w-0 flex-1 break-words font-medium">{row.column.name}</span>
            <span className={uiText.hint}>{row.column.linked_value
              ? `${row.column.linked_value.link_column} → ${row.column.linked_value.source_column}`
              : row.column.field_type}</span>
            {(row.column.sourced_value || row.kind === "new" && canSourceColumn(row.column)) && <SourcedDefinitionEditor
              value={row.column.sourced_value} fieldType={row.column.field_type} currency={row.kind === "new" ? row.column.currency : ""}
              tables={sourceTables} disabled={disabled} readOnly={row.kind === "existing"} onChange={(value) => onChange(rows.map((entry) => entry.key === row.key && entry.kind === "new" ? { ...entry, column: { ...entry.column, sourced_value: value } } : entry))} />}
            {row.kind === "new" && <Badge variant="secondary"><Plus className="mr-1 h-3 w-3" />{tr("physical-new-column")}</Badge>}
            {row.kind === "new" && (row.column.pushes || !!row.column.ledger_postings?.length) && <LedgerPushTargets column={row.column}
              links={ledgerLinks} targetTables={ledgerTargetTables} onAddLink={onAddLink} dates={ledgerDates} disabled={disabled}
              onChange={(postings) => onChange(rows.map((entry) => entry.key === row.key && entry.kind === "new" ? { ...entry, column: { ...entry.column, ledger_postings: postings } } : entry))} />}
            <Button size="icon" variant="ghost" disabled={disabled || index === 0}
              aria-label={tr("physical-move-up", { name: row.column.name })} onClick={() => move(index, -1)}>
              <ArrowUp />
            </Button>
            <Button size="icon" variant="ghost" disabled={disabled || index === rows.length - 1}
              aria-label={tr("physical-move-down", { name: row.column.name })} onClick={() => move(index, 1)}>
              <ArrowDown />
            </Button>
            <Button size="sm" variant="ghost" disabled={disabled || (row.kind === "existing" && !row.column.removable)}
              aria-label={tr("physical-remove-column", { name: row.column.name })}
              onClick={() => onChange(rows.filter((entry) => entry.key !== row.key))}>
              {tr("common-remove")}
            </Button>
          </div>
        ))}
        {rows.length === 0 && <p className={uiText.help}>{tr("physical-no-columns")}</p>}
        {removed.length > 0 && <div className="space-y-2 rounded-md border border-destructive/40 p-3">
          <p className="text-sm font-medium">{tr("physical-removal-title")}</p>
          {removed.map((entry) => <div key={entry.key} className="flex items-center justify-between gap-2 text-sm">
            <span className="break-words">{entry.column.name}</span>
            <Button size="sm" variant="outline" disabled={disabled} onClick={() => onChange([...rows, entry])}>
              {tr("physical-undo-removal")}
            </Button>
          </div>)}
        </div>}
        <p className={uiText.hint}>{tr("physical-dependency-hint")}</p>
        <div className="flex justify-end gap-2 border-t pt-3">
          <Button variant="outline" disabled={disabled || !dirty} onClick={onReset}>{tr("td-order-reset")}</Button>
          <Button disabled={disabled || !dirty} onClick={onSave}><Save />{tr("physical-save")}</Button>
        </div>
      </CardContent>
    </Card>
  );
}
