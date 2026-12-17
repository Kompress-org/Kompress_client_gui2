import { LinkMode } from "../../tables/lib/linkMode.ts";
import { restricted, type RecordStatus } from "./lifecycle.ts";
import { normalizeRecordId } from "./openExactRecord.ts";
import type { FieldDefinition } from "./state.ts";

export type MoveInput = {
  id: string;
  revision: string | number;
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

export type OwnerMoveGuard = {
  destinationId: string; destinationRevision: string; expectedValues: Record<string, string>;
};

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
  expectedValues: Record<string, string>;
  changes: { column: string; type: string; before: string; after: string }[];
  reset: string[];
};

function unavailable(): never {
  throw Object.assign(new Error(), { i18n_key: "owner-move-unavailable" });
}

function linkId(value: unknown) {
  return normalizeRecordId(value && typeof value === "object" && "id" in value ? value.id : value);
}

function projectionPath(field: FieldDefinition, root: string, fields: readonly FieldDefinition[]) {
  const path = [field];
  while (path[0].linkedValue?.linkColumn !== root) {
    const parent = fields.find(candidate => candidate.dataKey === path[0].linkedValue?.linkColumn);
    if (!parent?.linkedValue) return null;
    if (path.includes(parent)) unavailable();
    path.unshift(parent);
  }
  return path;
}

// Each nested projection reads the version selected by its parent. Never
// substitute the current linked row when a saved link cannot be resolved.
async function projectedValue(target: RecordData, path: FieldDefinition[], reader: MoveReader): Promise<string> {
  let row = target;
  for (let index = 0; index < path.length; index += 1) {
    const field = path[index];
    const column = field.linkedValue!.sourceColumn;
    if (!Object.hasOwn(row.data, column)) unavailable();
    const value = row.data[column];
    if (!value || index === path.length - 1) return value ?? "";
    const link = row.resolved_links?.[column];
    const version = normalizeRecordId(link?.saved?.version);
    if (!field.linkTargetTable || !link?.saved || String(link.id) !== value || !version) unavailable();
    const next = path[index + 1].linkedValue!.sourceColumn;
    if (index + 2 === path.length && Object.hasOwn(link.saved.data, next)) return link.saved.data[next];
    row = await reader.read(field.linkTargetTable, value, version);
  }
  return unavailable();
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
    if (!ownerTable || !oldId || !newId || status.revision !== String(revision)) unavailable();
    const [original, target, destination] = await Promise.all([
      reader.read(table, id), reader.read(ownerTable, newId), reader.status(ownerTable, newId),
    ]);
    if (restricted(destination)) throw reader.blocked(ownerTable, newId, destination);
    const newVersion = normalizeRecordId(target.row_version);
    if (!newVersion || !destination.dynamic || original.data[owner.dataKey] !== oldId
      || original.data.row_revision !== status.revision || target.data.row_revision !== destination.revision) unavailable();
    const move: OwnerMove = {
      id, ownerColumn: owner.dataKey, ownerTable, oldId, newId, newVersion, newRevision: destination.revision, expectedValues: Object.create(null),
      oldLabel: original.resolved_links?.[owner.dataKey]?.saved?.row_display_values ?? [],
      newLabel: target.row_display_values ?? [], labelTypes: owner.linkDisplayTypes ?? [], changes: [], reset: [],
    };
    for (const field of fields) {
      if (!field.linkedValue || (field.linkedValue.mode !== LinkMode.Copied && !field.linkedValue.overridable)) continue;
      const path = projectionPath(field, owner.dataKey, fields);
      if (!path) continue;
      if (!Object.hasOwn(original.data, field.dataKey)) unavailable();
      const before = original.data[field.dataKey];
      const input = data[field.dataKey];
      const override = field.linkedValue.overridable && typeof input === "string" && input !== "";
      // The grid may echo an old manual override. A move refreshes that
      // value unless the user supplied a different override in this edit.
      if (override && input === before) move.reset.push(field.dataKey);
      const after = override && input !== before ? input : await projectedValue(target, path, reader);
      move.expectedValues[field.dataKey] = after;
      if (before !== after) move.changes.push({
        column: field.originalDisplayName || field.dataKey, type: field.dataType, before, after,
      });
    }
    moves.push(move);
  }
  return moves;
}

export function moveGuard(move?: OwnerMove): OwnerMoveGuard | null {
  return move ? {
    destinationId: move.newId, destinationRevision: move.newRevision, expectedValues: move.expectedValues,
  } : null;
}

export function reviewedMoveData(
  data: Record<string, unknown>, moves: readonly OwnerMove[], id: string,
): Record<string, unknown> {
  const move = moves.find(candidate => candidate.id === id);
  if (!move) return data;
  if (linkId(data[move.ownerColumn]) !== move.newId) unavailable();
  const updated = { ...data };
  for (const column of move.reset) delete updated[column];
  updated[move.ownerColumn] = { id: move.newId, version: move.newVersion };
  return updated;
}
