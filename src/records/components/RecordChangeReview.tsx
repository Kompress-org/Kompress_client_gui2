import { stateLabel, unresolved } from "@/records/lib/calculationStates";
import { useSyncExternalStore } from "react";
import { translate as tr } from "@/i18n";
import { recordsApi } from "@/records/api";
import { RateChanges } from "@/modules/exchange_rates/components/RateChanges";
import type { PricingChoice } from "@/modules/pricing/lib/pricing";
import { LedgerChanges, sourcePosition, UnderlyingCopies, ValueChanges } from "./LedgerChanges";
import { statusLabel } from "@/records/components/RecordLifecycle";
import type { RecordStatus } from "@/records/lib/lifecycle";
import { linkDisplayValue } from "@/records/lib/linkSuggestions";
import { additionalChanges, changedRateDates, planRecordChanges, reviewedChangeData, changeGuard, changeReviewStatus, type RecordChangeGuard, type RecordChangePreview, type ChangeInput, type ChangeReader, type RecordChange } from "@/records/lib/recordChanges";
import type { FieldDefinition } from "@/records/lib/state";
import { invoke } from "@/shared/api/transport";
import { formatFieldValue, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { requestInteractionDialog } from "@/shared/utils/confirmService";
import { parseRecordCommandError } from "@/records/lib/recordCommandError";

type PreviewedChange = Pick<RecordChange, "id" | "owner"> & RecordChangePreview & { reviewRates?: boolean; references?: ReadonlyMap<string, string> };

export function RecordChangeReview({ table, moves, shownColumns }: { table: string; moves: readonly PreviewedChange[]; shownColumns?: ReadonlySet<string> }) {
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
        {move.changes.length > 0 && <ValueChanges changes={move.changes
          .filter(change => change.column !== move.owner?.ownerColumn && !shownColumns?.has(change.column))
          .map(change => {
            const target = move.references?.get(change.column);
            return target && target !== change.column ? { ...change, column: change.column + " · " + target } : change;
          })} />}
        {move.affected_records.map(record => {
          const edited = record.table_name === table && record.id === move.id;
          const problems = Object.entries(record.field_states).filter(([, state]) => unresolved(state));
          const ledger = move.ledgers.find(row => row.table_name === record.table_name && row.id === record.id);
          const changes = additionalChanges(record, [...(edited ? move.changes : []), ...(ledger?.changes ?? [])]);
          if (!problems.length && !changes.length) return null;
          return <section key={JSON.stringify([record.table_name, record.id])} className="space-y-1 border-t pt-2">
            {!edited && <h4 className="font-medium">{record.table_name} #{record.id}</h4>}
            <ValueChanges changes={changes} />
            {problems.map(([column, state]) => <p key={column} className="text-sm">
              <strong>{column}</strong> · {stateLabel(state, tr)}
            </p>)}
          </section>;
        })}
        {move.unlisted_records > 0 && <p className="text-muted-foreground">{tr("record-review-unlisted", { count: move.unlisted_records })}</p>}
        {!move.changes.length && !move.conversions.length && !move.affected_records.length && !move.unlisted_records &&
          <p className="text-muted-foreground">{tr("owner-move-unchanged")}</p>}
        <UnderlyingCopies changes={move.underlying_copies} />
        <LedgerChanges ledgers={move.ledgers} />
        {move.dependencies.length > 0 && <details className="border-t pt-2">
          <summary className="cursor-pointer font-medium">{tr("record-review-inputs")}</summary>
          <ul className="mt-1 space-y-1">
            {move.dependencies.map((edge, index) => <li key={index}>
              <span className="text-muted-foreground">{edge.input_table} #{edge.input_id} · {edge.input_column}</span>
              {" → "}{edge.table_name} #{edge.id} · {edge.column}
            </li>)}
          </ul>
        </details>}
      </section>
    ))}
  </div>;
}

export type ReviewedWrite = { data: Record<string, unknown>; guard: RecordChangeGuard | null };

/** All changes in a grid save are reviewed together, before its first write. */
export async function reviewRecordChanges(
  profile: string, table: string, fields: readonly FieldDefinition[], inputs: readonly ChangeInput[],
  expectedAffectedProfiles: string[] | null = null, pricingChoices: PricingChoice[] | null = null,
): Promise<Map<string, ReviewedWrite> | null> {
  const reader: ChangeReader = {
    status: (table, id) => invoke<RecordStatus>("record_status", { profile, table, id }),
    read: async (table, id) => {
      const result = await recordsApi.getRecord(profile, table, id);
      return result?.row ?? result;
    },
    blocked: (table, id, status) => new Error(`${table} #${id} · ${statusLabel(status)}`),
  };
  const moves = await planRecordChanges(table, fields, inputs, reader);
  const writes = new Map<string, ReviewedWrite>();
  const previews: PreviewedChange[] = [];
  for (const input of inputs) {
    const move = moves.find(candidate => candidate.id === input.id);
    const data = reviewedChangeData(input.data, moves, input.id);
    if (!move) {
      writes.set(input.id, { data, guard: null });
      continue;
    }
    const preview = await recordsApi.previewRecordChange(
      profile, table, input.id, data, input.revision, expectedAffectedProfiles, pricingChoices, changeGuard(move),
    );
    previews.push({ ...move, ...preview });
    writes.set(input.id, { data, guard: changeGuard(move, preview.preview_token) });
  }
  return await confirmChangePreviews(table, previews, inputs) ? writes : null;
}

/** A header can change a line's rate even without a rate field of its own. */
export async function saveReviewedUpdate(
  profile: string, table: string, input: ChangeInput, write: ReviewedWrite,
  profiles: string[] | null = null, pricing: PricingChoice[] | null = null,
) {
  const update = (guard: RecordChangeGuard | null) =>
    recordsApi.updateRecord(profile, table, input.id, write.data, input.revision, profiles, pricing, guard);
  try {
    return await update(write.guard);
  } catch (error) {
    if (write.guard || parseRecordCommandError(error)?.kind !== "rate-review-required") throw error;
    const preview = await recordsApi.previewRecordChange(
      profile, table, input.id, write.data, input.revision, profiles, pricing, { owner: null, previewToken: null },
    );
    if (!await confirmChangePreviews(table, [{ ...preview, id: input.id, owner: null }], [input])) return null;
    return update({ owner: null, previewToken: preview.preview_token });
  }
}

export async function confirmChangePreviews(
  table: string, previews: readonly PreviewedChange[], inputs: readonly ChangeInput[] = [],
): Promise<boolean> {
  if (!previews.length) return true;
  const { overlap, blocked } = changeReviewStatus(previews);
  const ownership = previews.some(move => move.owner !== null);
  const conversions = previews.some(move => move.conversions.length || move.reviewRates);
  const dates = inputs.length === 1 ? previews.flatMap(move => {
    const input = inputs.find(item => item.id === move.id);
    return input?.revertDate ? changedRateDates(table, input, move).map(column => ({ input, column })) : [];
  }) : [];
  const choice = await requestInteractionDialog({
    title: tr(ownership ? "owner-move-title" : conversions ? "fx-review-title" : "record-review-title"),
    description: tr(overlap ? "owner-move-overlap" : ownership ? "owner-move-help" : conversions ? "fx-review-help" : "record-review-help"),
    children: <RecordChangeReview table={table} moves={previews} />,
    buttons: [
      { id: "back", label: tr("common-back"), variant: "outline" },
      ...dates.map(({ column }, index) => ({
        id: String(index), label: tr("record-review-revert-date", { column }),
        variant: "secondary" as const,
      })),
      { id: "confirm", label: tr(ownership ? "owner-move-confirm" : "record-grid-save-changes"), disabled: blocked },
    ],
  });
  const revert = dates.find((_, index) => choice === String(index));
  if (revert) revert.input.revertDate?.(revert.column, revert.input.baseline[revert.column]);
  return !blocked && choice === "confirm";
}
