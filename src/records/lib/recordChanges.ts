import type { AffectedRecord } from "./calculationStates.ts";
import type { ValueWrite } from "./computedScripts.ts";
import type { RowRevision } from "@/records/lib/rowRevision";
import { restricted, type RecordStatus } from "./lifecycle.ts";
import { normalizeRecordId, type RecordVersion } from "./openExactRecord.ts";
import { sameCell, type LedgerTargetChange, type ValueChange } from "./recordCell.ts";
import type { FieldDefinition } from "./state.ts";
import { parseRecordCommandError } from "./recordCommandError.ts";
import type { RateChange } from "../../modules/exchange_rates/rateReview.ts";

export type ChangeInput = {
  id: string;
  revision: RowRevision;
  baseline: Record<string, string>;
  data: Record<string, unknown>;
  effectiveLinks?: Record<string, string>;
  refreshRateColumns?: string[];
  revertDate?: (column: string, value: string) => void;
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

export type ChangeReader = {
  status: (table: string, id: string) => Promise<RecordStatus>;
  read: (table: string, id: string) => Promise<RecordData>;
  blocked: (table: string, id: string, status: RecordStatus) => Error;
};

export type RecordChangePreview = {
  dependencies: {
    table_name: string; id: string; column: string;
    input_table: string; input_id: string; input_column: string;
  }[];
  affected_records: AffectedRecord[];
  /** More records that only read a changed value. */
  unlisted_records: number;
  conversions: RateChange[];
  preview_token: string; changes: ValueChange[]; underlying_copies: ValueChange[]; ledgers: LedgerTargetChange[];
  refreshed_sources: {
    column: string; source_id: string; before_version: RecordVersion; after_version: RecordVersion;
    before_entry_id: string | null; after_entry_id: string | null;
  }[];
};

/** Live calculations on the edited record appear only in affected_records. */
export function additionalChanges(record: AffectedRecord, shown: ValueChange[]) {
  return record.changes.filter(change => !shown.some(value => value.column === change.column
    && value.field_type === change.field_type && sameCell(value.before, change.before) && sameCell(value.after, change.after)
    && (!change.mode_before || change.mode_before === value.mode_before)
    && (!change.mode_after || change.mode_after === value.mode_after)));
}

export function changedRateDates(table: string, input: ChangeInput, preview: RecordChangePreview) {
  // Follow the reviewed rate's inputs only. An unrelated date may
  // have changed another formula during the same edit.
  const key = (table: string, id: string, column: string) => JSON.stringify([table, id, column]);
  const upstream = new Map<string, string[]>();
  for (const edge of preview.dependencies) {
    const target = key(edge.table_name, edge.id, edge.column);
    const sources = upstream.get(target) ?? [];
    sources.push(key(edge.input_table, edge.input_id, edge.input_column));
    upstream.set(target, sources);
  }
  const watched = new Set(preview.conversions.map(change => key(change.table_name, change.id, change.rate_column)));
  for (const target of watched) for (const source of upstream.get(target) ?? []) watched.add(source);
  return preview.changes.filter(({ column, field_type }) => field_type === "date"
    && typeof input.data[column] === "string" && Object.hasOwn(input.baseline, column)
    && input.data[column] !== input.baseline[column] && watched.has(key(table, input.id, column))
  ).map(change => change.column);
}

export function changeReviewStatus(previews: readonly RecordChangePreview[]) {
  const targets = new Set<string>();
  let overlap = false;
  for (const preview of previews) {
    const seen = new Set<string>();
    for (const target of [...preview.ledgers, ...preview.affected_records]) {
      const key = JSON.stringify([target.table_name, target.id]);
      if (seen.has(key)) continue;
      seen.add(key);
      if (targets.has(key)) overlap = true;
      targets.add(key);
    }
  }
  // Independent writes cannot promise a combined final balance for a shared target.
  const blocked = overlap || previews.some(move => !move.preview_token || move.ledgers.some(row => row.blocked_columns.length));
  return { overlap, blocked };
}

export type RecordChangeGuard = { owner: { id: string; revision: string } | null; previewToken: string; refreshRateColumns?: string[] };
export type RecordChangeRequest = Omit<RecordChangeGuard, "previewToken"> & { previewToken: null };

export type RecordChange = {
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
  return !!value && typeof value === "object" && "mode" in value && value.mode === "automatic";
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

function changedLinks(fields: readonly FieldDefinition[], { data, baseline, effectiveLinks }: ChangeInput) {
  return fields.filter(field => field.isLink && !field.linkedValue && Object.hasOwn(data, field.dataKey)
    && (linkId(data[field.dataKey], effectiveLinks?.[field.dataKey]) !== linkId(baseline[field.dataKey]) || acceptsVersion(data[field.dataKey])));
}

export async function saveWithReview<T>(
  input: ChangeInput, save: (data: ChangeInput["data"], guard: RecordChangeGuard | null) => Promise<T>,
  review: () => Promise<{ data: ChangeInput["data"]; guard: RecordChangeGuard } | null>,
) {
  if (!input.refreshRateColumns?.length) {
    try {
      return await save(input.data, null);
    } catch (error) {
      if (parseRecordCommandError(error)?.kind !== "rate-review-required") throw error;
    }
  }
  const confirmed = await review();
  return confirmed && save(confirmed.data, confirmed.guard);
}

/** Collect labels and pin the destination for a review the server already requested. */
export async function planRecordChanges(
  table: string, fields: readonly FieldDefinition[], inputs: readonly ChangeInput[], reader: ChangeReader,
): Promise<RecordChange[]> {
  const moves: RecordChange[] = [];
  for (const input of inputs) {
    const { id, revision, baseline, data, effectiveLinks, refreshRateColumns } = input;
    const changed = changedLinks(fields, input);
    const reviewRates = !!refreshRateColumns?.length;
    if (!id || (!changed.length && !reviewRates)) continue;
    const status = await reader.status(table, id);
    const owner = changed.find(field => field.dataKey === status.ownerColumn
      && linkId(data[field.dataKey], effectiveLinks?.[field.dataKey]) !== linkId(baseline[field.dataKey]));
    // Rules live on the server. A single review covers every affected link,
    // even when an owner and an ordinary reference change together.
    const references = new Map<string, string>();
    for (const field of changed) {
      if (field !== owner && status.reviewLinkColumns.includes(field.dataKey)) {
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

export function changeGuard(move: RecordChange): RecordChangeRequest;
export function changeGuard(move: RecordChange, previewToken: string): RecordChangeGuard;
export function changeGuard(move: RecordChange, previewToken: string | null = null): RecordChangeRequest | RecordChangeGuard {
  const owner = move.owner && { id: move.owner.newId, revision: move.owner.newRevision };
  const refresh = move.refreshRateColumns?.length ? { refreshRateColumns: move.refreshRateColumns } : {};
  return previewToken === null ? { owner, previewToken: null, ...refresh } : { owner, previewToken, ...refresh };
}

export function reviewedChangeData(
  data: Record<string, unknown>, moves: readonly RecordChange[], id: string,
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
