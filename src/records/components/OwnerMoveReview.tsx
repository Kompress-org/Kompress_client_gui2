import { useSyncExternalStore } from "react";
import { translate as tr } from "@/i18n";
import { recordsApi } from "@/records/api";
import { RateChanges } from "@/modules/exchange_rates/components/RateChanges";
import type { PricingChoice } from "@/modules/pricing/lib/pricing";
import { LedgerChanges, sourcePosition, UnderlyingCopies, ValueChanges } from "./LedgerChanges";
import { statusLabel } from "@/records/components/RecordLifecycle";
import type { RecordStatus } from "@/records/lib/lifecycle";
import { linkDisplayValue } from "@/records/lib/linkSuggestions";
import { planOwnerMoves, reviewedMoveData, moveGuard, type OwnerMoveGuard, type OwnerMovePreview, type MoveInput, type MoveReader, type OwnerMove } from "@/records/lib/ownerMoves";
import type { FieldDefinition } from "@/records/lib/state";
import { invoke } from "@/shared/api/transport";
import { formatFieldValue, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { requestConfirm } from "@/shared/utils/confirmService";

type PreviewedMove = OwnerMove & OwnerMovePreview;

export function OwnerMoveReview({ table, moves }: {
  table: string; moves: readonly (OwnerMovePreview & Pick<OwnerMove, "id" | "owner">)[];
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  return <div className="max-h-[55dvh] space-y-3 overflow-y-auto">
    {moves.map(move => (
      <section key={move.id} className="space-y-3 rounded-md border p-3 text-sm [overflow-wrap:anywhere]">
        <h3 className="font-medium">{table} #{move.id}</h3>
        {move.owner && <dl className="grid gap-3 sm:grid-cols-2">
          {([["owner-move-from", move.owner.oldId, move.owner.oldLabel], ["owner-move-to", move.owner.newId, move.owner.newLabel]] as const)
            .map(([label, id, parts]) => <div key={id}>
              <dt className="text-muted-foreground">{tr(label)}</dt>
              <dd className="font-medium">{move.owner?.ownerTable} #{id}</dd>
              <dd>{linkDisplayValue(parts.map((part, index) => formatFieldValue(part, move.owner?.labelTypes[index] ?? "text")))}</dd>
            </div>)}
        </dl>}
        {move.refreshed_sources.map(source => (
          <div className="flex flex-wrap justify-between gap-2" key={source.column}>
            <span>{source.column} · #{source.source_id}</span>
            <span className="tabular-nums">
              <span className="text-muted-foreground">{sourcePosition(source.before_version, source.before_entry_id)} → </span>
              <strong>{sourcePosition(source.after_version, source.after_entry_id)}</strong>
            </span>
          </div>
        ))}
        <RateChanges changes={move.conversions} />
        {move.changes.length ? <ValueChanges changes={move.changes} />
          : !move.conversions.length && <p className="text-muted-foreground">{tr("owner-move-unchanged")}</p>}
        <UnderlyingCopies changes={move.underlying_copies} />
        <LedgerChanges ledgers={move.ledgers} />
      </section>
    ))}
  </div>;
}

export type ReviewedWrite = { data: Record<string, unknown>; guard: OwnerMoveGuard | null };

/** All moves in a grid save are reviewed together, before its first write. */
export async function reviewOwnerMoves(
  profile: string, table: string, fields: readonly FieldDefinition[], inputs: readonly MoveInput[],
  expectedAffectedProfiles: string[] | null = null, pricingChoices: PricingChoice[] | null = null,
): Promise<Map<string, ReviewedWrite> | null> {
  const reader: MoveReader = {
    status: (table, id) => invoke<RecordStatus>("record_status", { profile, table, id }),
    read: async (table, id) => {
      const result = await recordsApi.getRecord(profile, table, id);
      return result?.row ?? result;
    },
    blocked: (table, id, status) => new Error(`${table} #${id} · ${statusLabel(status)}`),
  };
  const moves = await planOwnerMoves(table, fields, inputs, reader);
  const writes = new Map<string, ReviewedWrite>();
  const previews: PreviewedMove[] = [];
  const targets = new Set<string>();
  let overlap = false;
  for (const input of inputs) {
    const move = moves.find(candidate => candidate.id === input.id);
    const data = reviewedMoveData(input.data, moves, input.id);
    if (!move) {
      writes.set(input.id, { data, guard: null });
      continue;
    }
    const preview = await recordsApi.previewOwnerMove(
      profile, table, input.id, data, input.revision, expectedAffectedProfiles, pricingChoices, moveGuard(move),
    );
    for (const target of preview.ledgers) {
      const key = JSON.stringify([target.table_name, target.id]);
      if (targets.has(key)) overlap = true;
      targets.add(key);
    }
    const changes = preview.changes.filter(change => change.column !== move.owner?.ownerColumn)
      .map(change => {
        const target = move.references.get(change.column);
        return target && target !== change.column ? { ...change, column: change.column + " · " + target } : change;
      });
    previews.push({ ...move, ...preview, changes });
    writes.set(input.id, { data, guard: moveGuard(move, preview.preview_token) });
  }
  if (previews.length) {
    // Separate grid writes cannot promise a combined final balance for a shared target.
    const blocked = overlap || previews.some(move => !move.preview_token || move.ledgers.some(row => row.blocked_columns.length));
    const ownership = previews.some(move => move.owner !== null);
    const conversions = previews.some(move => move.conversions.length || move.reviewRates);
    const accepted = await requestConfirm({
      title: tr(ownership ? "owner-move-title" : conversions ? "fx-review-title" : "link-change-title"),
      description: tr(overlap ? "owner-move-overlap" : ownership ? "owner-move-help" : conversions ? "fx-review-help" : "link-change-help"),
      confirmLabel: tr(blocked ? "common-back" : ownership ? "owner-move-confirm" : "record-grid-save-changes"),
      children: <OwnerMoveReview table={table} moves={previews} />,
    });
    if (blocked || !accepted) return null;
  }
  return writes;
}
