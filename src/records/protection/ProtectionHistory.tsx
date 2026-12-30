import { useEffect, useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { translate as tr, translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { formatLocalDateTime, formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { useWorkspace } from "@/workspace/store";
import { displayRecordCell } from "../lib/displayRecordCell";
import type { RecordCell } from "../lib/recordCell";
import type { ProtectedRecord, Reason } from "./model";
import { causeText } from "./review";

const EventKind = { Unlocked: 11, Relocked: 12, Change: 13, IssuedCopied: 14 } as const;

type Entry = {
  id: string;
  kind: typeof EventKind[keyof typeof EventKind];
  at: string;
  actor: string;
  revision: string | null;
  reasons: Pick<Reason, "cause" | "source">[];
  changes: { column: string; before: RecordCell | null; after: RecordCell | null }[];
  copy: string | null;
};

function cell(value: RecordCell) {
  return "Temporal" in value ? formatTemporal(value.Temporal) : displayRecordCell(value);
}

function title(entry: Entry) {
  if (entry.kind === EventKind.Unlocked) return tr("protection-unlocked");
  if (entry.kind === EventKind.Relocked) return tr("protection-relocked");
  if (entry.kind === EventKind.IssuedCopied) return tr("protection-copied");
  if (entry.changes.length && entry.changes.every(change => !change.before)) return tr("protection-added");
  if (entry.changes.length && entry.changes.every(change => !change.after)) return tr("protection-removed");
  return tr("protection-changed");
}

export function ProtectionHistory({ profile, ownerProfile, table, id, epoch, close }: ProtectedRecord & { ownerProfile: string; epoch: number; close: () => void }) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const nav = useNavigate();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setError("");
    setEntries([]);
    void invoke<Entry[]>("protection_history", { profile, table, id }).then(
      rows => { if (active) setEntries(rows); },
      reason => { if (active) setError(translateError(reason)); },
    );
    return () => { active = false; };
  }, [profile, table, id, epoch]);

  function link(target: ProtectedRecord) {
    return <button type="button" className="underline" onClick={() => {
      if (!useWorkspace.getState().openExactRecord(target.profile, target.table, target.id)) {
        setError(tr("msg-cannot-open-the-selected-record"));
        return;
      }
      close();
      nav("/record?view=form");
    }}>{target.table} #{target.id}</button>;
  }

  if (!entries.length && !error) return null;
  return <section className="grid min-w-0 gap-2 text-sm [overflow-wrap:anywhere]">
    <h3 className="font-semibold">{tr("protection-history")}</h3>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {entries.map(entry => <details key={entry.id} className="rounded-md border p-3">
      <summary className="cursor-pointer">
        <span className="font-medium">{title(entry)}</span>{" "}
        <span className="text-xs text-muted-foreground">{[formatLocalDateTime(entry.at), entry.actor,
          entry.revision && tr("record-inspector-revision") + " " + entry.revision].filter(Boolean).join(" · ")}</span>
      </summary>
      {entry.reasons.map((reason, index) => <p key={index} className="mt-2">
        {tr(causeText[reason.cause])} {reason.source && link(reason.source)}
      </p>)}
      {entry.copy && <p className="mt-2">{link({ profile: ownerProfile, table, id: entry.copy })}</p>}
      {entry.kind === EventKind.Change && !entry.changes.length && <p className="mt-2">{tr("row-history-unavailable")}</p>}
      {entry.changes.length > 0 && <dl className="mt-2 divide-y">
        {entry.changes.map(change => <div key={change.column} className="grid gap-1 py-2 sm:grid-cols-[1fr_2fr]">
          <dt className="font-medium">{change.column}</dt>
          <dd className="whitespace-pre-wrap">
            {change.before && <p>{tr("protection-before")} <bdi>{cell(change.before)}</bdi></p>}
            {change.after && <p>{tr("protection-after")} <bdi>{cell(change.after)}</bdi></p>}
          </dd>
        </div>)}
      </dl>}
    </details>)}
  </section>;
}
