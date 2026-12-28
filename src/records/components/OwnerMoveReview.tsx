import { useSyncExternalStore } from "react";
import { translate as tr } from "@/i18n";
import { recordsApi } from "@/records/api";
import type { PricingChoice } from "@/modules/pricing/lib/pricing";
import { RecordChanges, sourcePosition, UnderlyingCopies, ValueChanges } from "./LedgerChanges";
import { linkDisplayValue } from "@/records/lib/linkSuggestions";
import { moveReviewStatus, saveWithReview, type OwnerMovePreview } from "@/records/lib/ownerMoves";
import type { RowRevision } from "@/records/lib/rowRevision";
import type { FieldDefinition } from "@/records/lib/state";
import { formatFieldValue, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { requestConfirm } from "@/shared/utils/confirmService";

type PreviewedMove = OwnerMovePreview & {
  id: string;
  labels?: { old: string[]; next: string[]; types: string[] };
};

export function OwnerMoveReview({ table, moves }: { table: string; moves: readonly PreviewedMove[] }) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  return <div className="max-h-[55dvh] space-y-3 overflow-y-auto">
    {moves.map(move => (
      <section key={move.id} className="space-y-3 rounded-md border p-3 text-sm [overflow-wrap:anywhere]">
        <h3 className="font-medium">{table} #{move.id}</h3>
        {move.owner && <dl className="grid gap-3 sm:grid-cols-2">
          {([["owner-move-from", move.owner.old_id, move.labels?.old], ["owner-move-to", move.owner.new_id, move.labels?.next]] as const)
            .map(([label, id, parts]) => <div key={id}>
              <dt className="text-muted-foreground">{tr(label)}</dt>
              <dd className="font-medium">{move.owner?.table_name} #{id}</dd>
              <dd>{linkDisplayValue((parts ?? []).map((part, index) => formatFieldValue(part, move.labels?.types[index] ?? "text")))}</dd>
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
        {move.changes.length ? <ValueChanges changes={move.changes} />
          : !move.records.length && !move.hidden_records && <p className="text-muted-foreground">{tr("owner-move-unchanged")}</p>}
        <UnderlyingCopies changes={move.underlying_copies} />
        <RecordChanges records={move.records} title={tr("save-other-records")} />
        {move.hidden_records > 0 && <p>{tr("save-hidden-records", { count: move.hidden_records })}</p>}
      </section>
    ))}
  </div>;
}

export function unlockWithReview<T>(
  table: string, id: string, save: (token: string | null) => Promise<T>, preview: () => Promise<OwnerMovePreview>,
) {
  return saveWithReview({
    save: (_, token) => save(token),
    preview,
    confirm: result => confirmMovePreviews(table, [{ ...result, id }]),
    confirmProfiles: async () => false,
  }, []);
}

export function saveRecordWithReview(
  profile: string, table: string, fields: readonly FieldDefinition[], id: string,
  data: Record<string, unknown>, revision: RowRevision,
  expectedAffectedProfiles: string[] | null = null, pricingChoices: PricingChoice[] | null = null,
  beforeWrite?: () => void,
) {
  const row = [profile, table, id, data, revision] as const;
  return saveWithReview({
    save: (profiles, token) => {
      // An owner or profile review can suspend a save before its next attempt.
      beforeWrite?.();
      return recordsApi.updateRecord(...row, profiles, pricingChoices, token);
    },
    preview: profiles => recordsApi.previewOwnerMove(...row, profiles, pricingChoices),
    confirm: async preview => {
      const move: PreviewedMove = { ...preview, id };
      if (preview.owner) {
        const { table_name, old_id, new_id } = preview.owner;
        const [old, next] = await Promise.all([old_id, new_id].map(ownerId => recordsApi.getRecord(profile, table_name, ownerId)));
        move.labels = {
          old: (old.row ?? old).row_display_values,
          next: (next.row ?? next).row_display_values,
          types: fields.find(field => field.linkTargetTable === table_name)?.linkDisplayTypes ?? [],
        };
      }
      return confirmMovePreviews(table, [move]);
    },
    confirmProfiles: profiles => requestConfirm({
      title: tr("common-save"),
      description: tr("record-confirm-profiles", { profiles: profiles.join(", ") }),
      confirmLabel: tr("record-confirm-save"),
      cancelLabel: tr("common-cancel"),
      tone: "warning",
    }),
  }, expectedAffectedProfiles);
}

export async function confirmMovePreviews(table: string, previews: readonly PreviewedMove[]): Promise<boolean> {
  if (!previews.length) return true;
  const { overlap, blocked } = moveReviewStatus(previews);
  const ownership = previews.some(move => move.owner !== null);
  const accepted = await requestConfirm({
    title: tr(ownership ? "owner-move-title" : "link-change-title"),
    description: tr(overlap ? "owner-move-overlap" : ownership ? "owner-move-help" : "link-change-help"),
    confirmLabel: tr(blocked ? "common-back" : ownership ? "owner-move-confirm" : "record-grid-save-changes"),
    children: <OwnerMoveReview table={table} moves={previews} />,
  });
  return !blocked && accepted;
}
