import { useSyncExternalStore } from "react";
import { translate as tr } from "@/i18n";
import { recordsApi } from "@/records/api";
import { RecordValueComparison } from "@/records/components/RecordModals";
import { statusLabel } from "@/records/components/RecordLifecycle";
import type { RecordStatus } from "@/records/lib/lifecycle";
import { linkDisplayValue } from "@/records/lib/linkSuggestions";
import { planOwnerMoves, reviewedMoveData, moveGuard, type OwnerMoveGuard, type MoveInput, type MoveReader, type OwnerMove } from "@/records/lib/ownerMoves";
import type { FieldDefinition } from "@/records/lib/state";
import { invoke } from "@/shared/api/transport";
import { formatFieldValue, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { requestConfirm } from "@/shared/utils/confirmService";

function display(value: string, type: string) {
  return value === "" ? tr("record-lookup-unset") : formatFieldValue(value, type.split("(")[0]);
}

function OwnerMoveReview({ table, moves }: { table: string; moves: readonly OwnerMove[] }) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  return <div className="max-h-[55dvh] space-y-3 overflow-y-auto">
    {moves.map(move => (
      <section key={move.id} className="space-y-3 rounded-md border p-3 text-sm [overflow-wrap:anywhere]">
        <h3 className="font-medium">{table} #{move.id}</h3>
        <dl className="grid gap-3 sm:grid-cols-2">
          {([["owner-move-from", move.oldId, move.oldLabel], ["owner-move-to", move.newId, move.newLabel]] as const)
            .map(([label, id, parts]) => <div key={id}>
              <dt className="text-muted-foreground">{tr(label)}</dt>
              <dd className="font-medium">{move.ownerTable} #{id}</dd>
              <dd>{linkDisplayValue(parts.map((part, index) => formatFieldValue(part, move.labelTypes[index] ?? "text")))}</dd>
            </div>)}
        </dl>
        {move.changes.length ? <RecordValueComparison values={move.changes.map(change => ({
          column: change.column, saved: display(change.before, change.type), latest: display(change.after, change.type),
        }))} /> : <p className="text-muted-foreground">{tr("owner-move-unchanged")}</p>}
      </section>
    ))}
  </div>;
}

export type ReviewedWrite = { data: Record<string, unknown>; guard: OwnerMoveGuard | null };

/** All moves in a grid save are reviewed together, before its first write. */
export async function reviewOwnerMoves(
  profile: string, table: string, fields: readonly FieldDefinition[], inputs: readonly MoveInput[],
): Promise<Map<string, ReviewedWrite> | null> {
  const reader: MoveReader = {
    status: (table, id) => invoke<RecordStatus>("record_status", { profile, table, id }),
    read: async (table, id, version) => {
      const result = version
        ? await recordsApi.getRecordVersion(profile, table, id, version)
        : await recordsApi.getRecord(profile, table, id);
      return result?.row ?? result;
    },
    blocked: (table, id, status) => new Error(`${table} #${id} · ${statusLabel(status)}`),
  };
  const moves = await planOwnerMoves(table, fields, inputs, reader);
  if (moves.length) {
    if (!await requestConfirm({
      title: tr("owner-move-title"), description: tr("owner-move-help"), confirmLabel: tr("owner-move-confirm"),
      children: <OwnerMoveReview table={table} moves={moves} />,
    })) return null;
    // The server compares the reviewed values under both owner locks.
  }
  const byId = new Map(moves.map(move => [move.id, move] as const));
  return new Map(inputs.map(input => [input.id, {
    data: reviewedMoveData(input.data, moves, input.id), guard: moveGuard(byId.get(input.id)),
  }] as const));
}
