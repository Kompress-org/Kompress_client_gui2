import type { RowRevision } from "@/records/lib/rowRevision";
import { restricted, type RecordStatus } from "./lifecycle.ts";
import { normalizeRecordId } from "./openExactRecord.ts";
import type { LedgerTargetChange, ValueChange } from "./recordCell.ts";
import type { FieldDefinition } from "./state.ts";

export type MoveInput = {
  id: string;
  revision: RowRevision;
  baseline: Record<string, string>;
  data: Record<string, unknown>;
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
  read: (table: string, id: string, version?: string) => Promise<RecordData>;
  blocked: (table: string, id: string, status: RecordStatus) => Error;
};

export type OwnerMovePreview = {
  preview_token: string; changes: ValueChange[]; underlying_copies: ValueChange[]; ledgers: LedgerTargetChange[];
};

export type OwnerMoveGuard = { destinationId: string; destinationRevision: string; previewToken: string };
export type OwnerMoveRequest = Omit<OwnerMoveGuard, "previewToken"> & { previewToken: null };

export type OwnerMove = {
  id: string;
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

function linkId(value: unknown) {
  return normalizeRecordId(value && typeof value === "object" && "id" in value ? value.id : value);
}

export async function planOwnerMoves(
  table: string, fields: readonly FieldDefinition[], inputs: readonly MoveInput[], reader: MoveReader,
): Promise<OwnerMove[]> {
  const moves: OwnerMove[] = [];
  for (const { id, revision, baseline, data } of inputs) {
    // Most edits need no extra reads. New rows never move an existing child.
    const changed = fields.filter(field => field.isLink && !field.linkedValue && Object.hasOwn(data, field.dataKey)
      && linkId(data[field.dataKey]) !== linkId(baseline[field.dataKey]));
    if (!id || !changed.length) continue;
    const status = await reader.status(table, id);
    const owner = changed.find(field => field.dataKey === status.ownerColumn);
    if (!owner) continue;
    if (restricted(status)) throw reader.blocked(table, id, status);
    const ownerTable = owner.linkTargetTable;
    const newId = linkId(data[owner.dataKey]);
    const oldId = linkId(baseline[owner.dataKey]);
    if (!ownerTable || !oldId || !newId || status.revision !== normalizeRecordId(revision)) unavailable();
    const [original, target, destination] = await Promise.all([
      reader.read(table, id), reader.read(ownerTable, newId), reader.status(ownerTable, newId),
    ]);
    if (restricted(destination)) throw reader.blocked(ownerTable, newId, destination);
    const newVersion = normalizeRecordId(target.row_version);
    if (!newVersion || !destination.dynamic || original.data[owner.dataKey] !== oldId
      || original.data.row_revision !== status.revision || target.data.row_revision !== destination.revision) unavailable();
    const move: OwnerMove = {
      id, ownerColumn: owner.dataKey, ownerTable, oldId, newId, newVersion, newRevision: destination.revision,
      oldLabel: original.resolved_links?.[owner.dataKey]?.saved?.row_display_values ?? [],
      newLabel: target.row_display_values ?? [], labelTypes: owner.linkDisplayTypes ?? [],
    };
    moves.push(move);
  }
  return moves;
}

export function moveGuard(move: OwnerMove): OwnerMoveRequest;
export function moveGuard(move: OwnerMove, previewToken: string): OwnerMoveGuard;
export function moveGuard(move: OwnerMove, previewToken: string | null = null): OwnerMoveRequest | OwnerMoveGuard {
  const destination = { destinationId: move.newId, destinationRevision: move.newRevision };
  return previewToken === null ? { ...destination, previewToken: null } : { ...destination, previewToken };
}

export function reviewedMoveData(
  data: Record<string, unknown>, moves: readonly OwnerMove[], id: string,
): Record<string, unknown> {
  const move = moves.find(candidate => candidate.id === id);
  if (!move) return data;
  if (linkId(data[move.ownerColumn]) !== move.newId) unavailable();
  const updated = { ...data };
  updated[move.ownerColumn] = { id: move.newId, version: move.newVersion };
  return updated;
}
