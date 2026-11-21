import type { SaveOperation } from "./saveOperation.ts";
import { isRowKey, sameRow, type RowKey } from "./rowKey.ts";

export const DRAFT_SNAPSHOT_VERSION = 4;

/** A table keeps one draft per saved record and one for its new entry. */
export type DraftSnapshotIdentity = {
  serverId: string;
  user: string;
  profile: string;
  table: string;
  row: RowKey;
};

export type DraftSnapshot = DraftSnapshotIdentity & {
  version: typeof DRAFT_SNAPSHOT_VERSION;
  fieldKeys: string[];
  companyQueries?: Record<string, string>;
  values: Record<string, string>;
  baselineValues: Record<string, string>;
  rowRevision: number;
  stickyValues: Record<string, string>;
  lastRowValues: Record<string, string>;
  createOperation?: SaveOperation;
};

type SnapshotStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function storageKey(identity: DraftSnapshotIdentity): string {
  return `record-draft:v${DRAFT_SNAPSHOT_VERSION}:${encodeURIComponent(identity.serverId)}:${encodeURIComponent(identity.user)}:${encodeURIComponent(identity.profile)}:${encodeURIComponent(identity.table)}:${identity.row.kind === "new" ? "new" : `record:${identity.row.id}`}`;
}

function stringRecord(value: unknown, allowedKeys: Set<string>): value is Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(([key, item]) => allowedKeys.has(key) && typeof item === "string");
}

export function writeDraftSnapshot(storage: SnapshotStorage, snapshot: DraftSnapshot): boolean {
  try {
    storage.setItem(storageKey(snapshot), JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

export function readDraftSnapshot(
  storage: SnapshotStorage,
  identity: DraftSnapshotIdentity,
  expectedFieldKeys: readonly string[],
): DraftSnapshot | null {
  try {
    const raw = storage.getItem(storageKey(identity));
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const candidate = value as Partial<DraftSnapshot>;
    const expected = [...expectedFieldKeys].sort();
    const actual = Array.isArray(candidate.fieldKeys) && candidate.fieldKeys.every((key) => typeof key === "string")
      ? [...candidate.fieldKeys].sort()
      : null;
    const allowed = new Set(expectedFieldKeys);
    if (
      candidate.version !== DRAFT_SNAPSHOT_VERSION
      || candidate.serverId !== identity.serverId
      || candidate.user !== identity.user
      || candidate.profile !== identity.profile
      || candidate.table !== identity.table
      || !isRowKey(candidate.row) || !sameRow(candidate.row, identity.row)
      || !actual
      || actual.length !== expected.length
      || actual.some((key, index) => key !== expected[index])
      || (candidate.companyQueries !== undefined && !stringRecord(candidate.companyQueries, allowed))
      || !stringRecord(candidate.values, allowed)
      || !stringRecord(candidate.baselineValues, allowed)
      || !stringRecord(candidate.stickyValues, allowed)
      || !stringRecord(candidate.lastRowValues, allowed)
      || typeof candidate.rowRevision !== "number"
      || !Number.isSafeInteger(candidate.rowRevision)
      || candidate.rowRevision < 0
    ) return null;
    if (expected.some((key) => !(key in candidate.values!) || !(key in candidate.baselineValues!))) return null;
    return candidate as DraftSnapshot;
  } catch {
    return null;
  }
}

export function removeDraftSnapshot(storage: SnapshotStorage, identity: DraftSnapshotIdentity): void {
  try {
    storage.removeItem(storageKey(identity));
  } catch {
    // Local recovery is best-effort (private mode and quota policies may throw).
  }
}
