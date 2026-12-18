import { exactRecordTarget, normalizeRecordVersion, type ExactRecordTarget, type RecordVersion } from "../lib/openExactRecord.ts";

export type SavedVersionHistoryHit = {
  id: unknown;
  version?: unknown;
  row_version?: unknown;
  rowVersion?: unknown;
  version_number?: unknown;
  versionNumber?: unknown;
  profile_name?: unknown;
  profileName?: unknown;
  table_name?: unknown;
  tableName?: unknown;
  [key: string]: unknown;
};

export function savedVersionFromHit(hit: SavedVersionHistoryHit): RecordVersion | null {
  return normalizeRecordVersion(
    hit.version ?? hit.row_version ?? hit.rowVersion ?? hit.version_number ?? hit.versionNumber,
  );
}

export function savedVersionTargetFromHit(
  hit: SavedVersionHistoryHit,
  fallbackProfile: string,
  fallbackTable: string,
): ExactRecordTarget | null {
  const version = savedVersionFromHit(hit);
  if (!version) return null;
  return exactRecordTarget(
    String(hit.profile_name ?? hit.profileName ?? fallbackProfile),
    String(hit.table_name ?? hit.tableName ?? fallbackTable),
    hit.id,
    version,
  );
}
