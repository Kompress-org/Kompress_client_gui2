import { displayRecordCell as display } from "../lib/displayRecordCell";
import { useSyncExternalStore } from "react";
import { translate as tr } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";

import type { LedgerTargetChange, RecordValueMode, ValueChange } from "../lib/recordCell";
import type { ModeChange } from "../lib/computedScripts";
export type { LedgerTargetChange, ValueChange } from "../lib/recordCell";

export function sourcePosition(version: string, entry: string | null) {
  return [tr("dynamic-v-version", { version }), entry && tr("copied-fields-movement", { id: entry })].filter(Boolean).join(" · ");
}

export function modeLabel(mode: RecordValueMode) {
  switch (mode) {
    case "manual": return tr("copied-fields-manual");
    case "calculated": return tr("record-calculated");
    case "copied": return tr("copied-fields-saved-copy");
  }
}

export function ModeChanges({ changes }: { changes: (ModeChange & { id?: string })[] }) {
  if (!changes.length) return null;
  return <ul aria-live="polite" className="max-h-24 shrink-0 space-y-1 overflow-y-auto border-b bg-muted/40 px-4 py-2 text-sm">
    {changes.map(({ id, column, before, after }, index) => (
      <li key={index} className="flex flex-wrap items-baseline gap-x-2 [overflow-wrap:anywhere]">
        <span className="font-medium">{id && `#${id} · `}{column}</span>
        <span className="text-muted-foreground">{modeLabel(before)} →</span>
        <strong className="font-medium">{modeLabel(after)}</strong>
      </li>
    ))}
  </ul>;
}

export function ValueChanges({ changes, blocked = [] }: { changes: ValueChange[]; blocked?: string[] }) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  return <dl className="divide-y text-sm [overflow-wrap:anywhere]">
    {changes.map(({ column, field_type, before, after, retained_manual, mode_before, mode_after }) => {
      const negative = blocked.includes(column);
      return <div key={column} className="grid gap-1 py-1.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <dt>{column}</dt>
        <dd className="whitespace-pre-wrap tabular-nums">
          <span className="text-muted-foreground">{display(before, field_type)}{mode_before && ` · ${modeLabel(mode_before)}`} → </span>
          <strong className={negative ? "text-destructive" : "font-medium"}>
            {display(after, field_type)}{mode_after && ` · ${modeLabel(mode_after)}`}
          </strong>
          {retained_manual && <div className="font-medium">{tr("copied-fields-manual")} · {display(retained_manual, field_type)}</div>}
          {negative && <span className="ml-2 text-destructive">{tr("correction-negative")}</span>}
        </dd>
      </div>;
    })}
  </dl>;
}

export function UnderlyingCopies({ changes }: { changes?: ValueChange[] }) {
  if (!changes?.length) return null;
  return <section className="space-y-1 border-t pt-2">
    <h4 className="text-sm font-medium">{tr("owner-move-underlying")}</h4>
    <ValueChanges changes={changes} />
  </section>;
}

export function LedgerChanges({ ledgers }: { ledgers: LedgerTargetChange[] }) {
  if (!ledgers.length) return null;
  return <div className="space-y-2 border-t pt-2">
    <h4 className="text-sm font-medium">{tr("ledger-preview-title")}</h4>
    {ledgers.map(row => <section key={JSON.stringify([row.table_name, row.id])} className="rounded-md bg-muted/40 p-2">
      <h5 className="text-sm font-medium">{row.table_name} #{row.id}</h5>
      <ValueChanges changes={row.changes} blocked={row.blocked_columns} />
    </section>)}
    {ledgers.some(row => row.blocked_columns.length > 0) && <ErrorAlert>{tr("ledger-preview-blocked")}</ErrorAlert>}
  </div>;
}
