import type { ValueWrite } from "./computedScripts.ts";
import type { RowRevision } from "@/records/lib/rowRevision";
import { isCompanyTable } from "./companies.ts";
import { restricted, type RecordStatus } from "./lifecycle.ts";
import { normalizeRecordId, type RecordVersion } from "./openExactRecord.ts";
import type { LedgerTargetChange, ValueChange } from "./recordCell.ts";
import type { FieldDefinition } from "./state.ts";
import { needsRateReview } from "../../modules/exchange_rates/rateFields.ts";
import type { RateChange } from "../../modules/exchange_rates/rateReview.ts";

export type MoveInput = {
  id: string;
  revision: RowRevision;
  baseline: Record<string, string>;
  data: Record<string, unknown>;
  effectiveLinks?: Record<string, string>;
  refreshRateColumns?: string[];
};

type Link = {
  id: string | number;
  saved?: { version: string | number; data: Record<string, string>; row_display_values?: string[] } | null;
};

type RecordData = {
  data: Record<string, string>;
  row_version: string | number;
  row_display_values?: string[];
  resolved_links?: Record<string, Link>;
};

export type MoveReader = {
  status: (table: string, id: string) => Promise<RecordStatus>;
  read: (table: string, id: string) => Promise<RecordData>;
  blocked: (table: string, id: string, status: RecordStatus) => Error;
};

export type OwnerMovePreview = {
  conversions: RateChange[];
  preview_token: string; changes: ValueChange[]; underlying_copies: ValueChange[]; ledgers: LedgerTargetChange[];
  refreshed_sources: {
    column: string; source_id: string; before_version: RecordVersion; after_version: RecordVersion;
    before_entry_id: string | null; after_entry_id: string | null;
  }[];
};

export function moveReviewStatus(previews: readonly OwnerMovePreview[]) {
  const targets = new Set<string>();
  let overlap = false;
  for (const preview of previews) {
    for (const target of preview.ledgers) {
      const key = JSON.stringify([target.table_name, target.id]);
      if (targets.has(key)) overlap = true;
      targets.add(key);
    }
  }
  // Independent writes cannot promise a combined final balance for a shared target.
  const blocked = overlap || previews.some(move => !move.preview_token || move.ledgers.some(row => row.blocked_columns.length));
  return { overlap, blocked };
}

export type OwnerMoveGuard = { owner: { id: string; revision: string } | null; previewToken: string; refreshRateColumns?: string[] };
export type OwnerMoveRequest = Omit<OwnerMoveGuard, "previewToken"> & { previewToken: null };

export type OwnerMove = {
  id: string;
  reviewRates: boolean;
  refreshRateColumns?: string[];
  owner: OwnerChange | null;
  references: ReadonlyMap<string, string>;
};

type OwnerChange = {
  ownerColumn: string;
  ownerTable: string;
  oldId: string;
  newId: string;
  oldLabel: string[];
  newLabel: string[];
  labelTypes: string[];
  newVersion: string;
  newRevision: string;
};

function unavailable(): never {
  throw Object.assign(new Error(), { i18n_key: "owner-move-unavailable" });
}

function isManualWrite(value: unknown): value is Extract<ValueWrite, { mode: "manual" }> {
  return !!value && typeof value === "object" && "value" in value && "mode" in value && value.mode === "manual";
}

function isDerivedWrite(value: unknown): boolean {
  return !!value && typeof value === "object" && "mode" in value && (value.mode === "automatic" || value.mode === "reset");
}

function linkId(input: unknown, effective?: string) {
  if (isDerivedWrite(input)) return normalizeRecordId(effective);
  const value = isManualWrite(input) ? input.value : input;
  return normalizeRecordId(value && typeof value === "object" && "id" in value ? value.id : value);
}

function acceptsVersion(input: unknown) {
  const value = isManualWrite(input) ? input.value : input;
  return !!value && typeof value === "object" && "version" in value && value.version != null;
}

function changedLinks(fields: readonly FieldDefinition[], { data, baseline, effectiveLinks }: MoveInput) {
  return fields.filter(field => field.isLink && !field.linkedValue && Object.hasOwn(data, field.dataKey)
    && (linkId(data[field.dataKey], effectiveLinks?.[field.dataKey]) !== linkId(baseline[field.dataKey]) || acceptsVersion(data[field.dataKey])));
}

/** Only offer a separate, ordinary save when the refresh was the sole reason for review. */
export function canSaveWithoutRefresh(fields: readonly FieldDefinition[], input: MoveInput): boolean {
  return !!input.id && !!input.refreshRateColumns?.length
    && input.refreshRateColumns.every(key => normalizeRecordId(input.baseline[key]))
    && !needsRateReview(fields, input.baseline, input.data) && !changedLinks(fields, input).length;
}

export async function planOwnerMoves(
  table: string, fields: readonly FieldDefinition[], inputs: readonly MoveInput[], reader: MoveReader,
): Promise<OwnerMove[]> {
  const moves: OwnerMove[] = [];
  for (const input of inputs) {
    const { id, revision, baseline, data, effectiveLinks, refreshRateColumns } = input;
    // Most edits need no extra reads. New rows never move an existing child.
    const changed = changedLinks(fields, input);
    const reviewRates = !!refreshRateColumns?.length || needsRateReview(fields, baseline, data);
    if (!id || (!changed.length && !reviewRates)) continue;
    const status = await reader.status(table, id);
    const owner = changed.find(field => field.dataKey === status.ownerColumn
      && linkId(data[field.dataKey], effectiveLinks?.[field.dataKey]) !== linkId(baseline[field.dataKey]));
    // Rules live on the server. A single review covers every affected link,
    // even when an owner and an ordinary reference change together.
    const references = new Map<string, string>();
    for (const field of changed) {
      if (field !== owner && (status.reviewLinkColumns.includes(field.dataKey)
        || (acceptsVersion(data[field.dataKey]) && !isCompanyTable(field.linkTargetTable)))) {
        references.set(field.dataKey, field.linkTargetTable ?? field.displayName);
      }
    }
    if (!owner && !references.size && !reviewRates) continue;
    if (restricted(status)) throw reader.blocked(table, id, status);
    if (status.revision !== normalizeRecordId(revision)) unavailable();
    if (!owner) {
      // A reference can point to a locked record. Only owners need to be editable.
      moves.push({ id, references, owner: null, refreshRateColumns, reviewRates });
      continue;
    }
    const ownerTable = owner.linkTargetTable;
    const newId = linkId(data[owner.dataKey], effectiveLinks?.[owner.dataKey]);
    const oldId = linkId(baseline[owner.dataKey]);
    if (!ownerTable || !oldId || !newId) unavailable();
    const [original, target, destination] = await Promise.all([
      reader.read(table, id), reader.read(ownerTable, newId), reader.status(ownerTable, newId),
    ]);
    if (restricted(destination)) throw reader.blocked(ownerTable, newId, destination);
    const newVersion = normalizeRecordId(target.row_version);
    if (!newVersion || !destination.dynamic || original.data[owner.dataKey] !== oldId
      || original.data.row_revision !== status.revision || target.data.row_revision !== destination.revision) unavailable();
    const move: OwnerChange = {
      ownerColumn: owner.dataKey, ownerTable, oldId, newId, newVersion, newRevision: destination.revision,
      oldLabel: original.resolved_links?.[owner.dataKey]?.saved?.row_display_values ?? [],
      newLabel: target.row_display_values ?? [], labelTypes: owner.linkDisplayTypes ?? [],
    };
    moves.push({ id, references, owner: move, refreshRateColumns, reviewRates });
  }
  return moves;
}

export function moveGuard(move: OwnerMove): OwnerMoveRequest;
export function moveGuard(move: OwnerMove, previewToken: string): OwnerMoveGuard;
export function moveGuard(move: OwnerMove, previewToken: string | null = null): OwnerMoveRequest | OwnerMoveGuard {
  const owner = move.owner && { id: move.owner.newId, revision: move.owner.newRevision };
  const refresh = move.refreshRateColumns?.length ? { refreshRateColumns: move.refreshRateColumns } : {};
  return previewToken === null ? { owner, previewToken: null, ...refresh } : { owner, previewToken, ...refresh };
}

export function reviewedMoveData(
  data: Record<string, unknown>, moves: readonly OwnerMove[], id: string,
): Record<string, unknown> {
  const move = moves.find(candidate => candidate.id === id)?.owner;
  // The guard carries the reviewed destination. Server-derived selections have no payload.
  if (!move || isDerivedWrite(data[move.ownerColumn])) return data;
  if (linkId(data[move.ownerColumn]) !== move.newId) unavailable();
  const updated = { ...data };
  const input = data[move.ownerColumn];
  const selection = { id: move.newId, version: move.newVersion };
  updated[move.ownerColumn] = isManualWrite(input) ? { ...input, value: selection } : selection;
  return updated;
}
