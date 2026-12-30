import { useSyncExternalStore } from "react";
import { translate as tr } from "@/i18n";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";

import type { RecordCell } from "../lib/recordCell";
import { displayRecordCell } from "../lib/displayRecordCell";

export type Movement = { column: string; entryId: null; createdAt: null } | {
  column: string; entryId: string; balance: RecordCell | null; unit: string;
  added: RecordCell | null; subtracted: RecordCell | null; createdAt: string; corrects: string | null;
};

export function LedgerMovements({ movements }: { movements: Movement[] }) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  if (!movements.length) return null;
  return (
    <section className="my-2 grid min-w-0 gap-1">
      <h3 className="text-sm font-semibold">{tr("row-ledger-movements")}</h3>
      {movements.map((m) => m.entryId === null ? (
        <p key={m.column} className="text-xs text-muted-foreground">{m.column} · {tr("row-ledger-empty")}</p>
      ) : (
        <details key={JSON.stringify([m.column, m.entryId])} className="rounded-md border p-2 text-sm [overflow-wrap:anywhere]">
          <summary className="cursor-pointer font-medium">{m.column} · #{m.entryId} · {displayRecordCell(m.balance)} {m.unit}</summary>
          <div className="mt-2 grid gap-1 text-xs tabular-nums">
            <time dateTime={m.createdAt}>{formatLocalDateTime(m.createdAt, "minute")}</time>
            {m.added && <span>{tr("row-ledger-added")} +{displayRecordCell(m.added)} {m.unit}</span>}
            {m.subtracted && <span>{tr("row-ledger-subtracted")} −{displayRecordCell(m.subtracted)} {m.unit}</span>}
            <span>{tr("row-ledger-balance")} {displayRecordCell(m.balance)} {m.unit}</span>
            {m.corrects && <span>{tr("row-ledger-corrects")} #{m.corrects}</span>}
          </div>
        </details>
      ))}
    </section>
  );
}
