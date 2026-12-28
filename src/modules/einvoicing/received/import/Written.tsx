import { ArrowRight } from "lucide-react";
import { translate as tr } from "@/i18n";
import type { Group, LinkedRecord } from "@/modules/connect_tables/api";
import { RecordButton } from "@/modules/connect_tables/review/RecordButton";
import { recordHeading } from "@/modules/connect_tables/review/sourceState";
import type { Receipt } from "@/modules/connect_tables/review/useDocuments";
import { rowLabel } from "@/modules/connect_tables/review/values";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import type { Target } from "./useReceived";

function counted(rows: Receipt["rows"]) {
  const created = rows.filter(row => row.created).length;
  return [created && tr("received-import-created", { count: created }), created < rows.length && tr("received-import-updated", { count: rows.length - created })]
    .filter(Boolean).join(" · ");
}

/** What the invoice became, and the way to the next one that waits. `next` is undefined until it is known. */
export function Written({ year, groups, receipt, records, next, openNext, back }: {
  year: string; groups: Group[]; receipt?: Receipt; records: LinkedRecord[]; next: Target | null | undefined; openNext: (next: Target) => void; back: () => void;
}) {
  const tables = new Map<number, Receipt["rows"]>();
  for (const row of receipt?.rows ?? []) tables.set(row.table.id, [...tables.get(row.table.id) ?? [], row]);
  return <FeedbackAlert tone="success" descriptionClassName="grid gap-3">
    <strong className="text-foreground">{tr(receipt ? "received-import-written" : "received-import-already", { year })}</strong>
    {tables.size > 0 && <ul className="grid gap-1">
      {[...tables.values()].map(rows => <li key={rows[0].table.id} className="flex flex-wrap items-center gap-x-3">
        <span className="font-medium text-foreground">{recordHeading(groups, rows[0].table)}</span>
        <span className="tabular-nums">{counted(rows)}</span>
        {rows.length === 1 ? <RecordButton profile={year} table={rows[0].table} row={rows[0].row} label={tr("gui-open")} />
          : <details className="min-w-0"><summary className="cursor-pointer text-primary-text">{tr("gui-open")} ({rows.length})</summary>
            <ol className="list-decimal pl-6">{rows.map((row, index) => <li key={index}><RecordButton profile={year} table={row.table} row={row.row}
              label={tr(row.created ? "connect-review-created" : "connect-review-updated", { table: row.table.name })} /></li>)}</ol>
          </details>}
      </li>)}
    </ul>}
    {!receipt && records.length > 0 && <div className="flex flex-wrap gap-x-4">
      {records.map(({ table, row, display }) => <RecordButton key={`${table.id}/${row}`} profile={year} table={table} row={row}
        label={`${recordHeading(groups, table)} ${rowLabel(display, row)}`} />)}
    </div>}
    <div className="flex flex-wrap gap-2">
      {next && <Button autoFocus onClick={() => openNext(next)}>{tr("received-import-next")}<ArrowRight /></Button>}
      {next !== undefined && <Button autoFocus={!next} variant={next ? "outline" : "default"} onClick={back}>{tr("received-import-back")}</Button>}
    </div>
  </FeedbackAlert>;
}
