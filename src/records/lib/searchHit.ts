import { translate as tr } from "@/i18n";
import { normalizeRecordId, normalizeRecordVersion, type RecordId, type RecordVersion } from "./openExactRecord.ts";

export type SearchHitAssessment =
  | { kind: "current"; id: RecordId; label: string }
  | { kind: "saved_version"; id: RecordId; version: RecordVersion; label: string }
  | { kind: "stale"; id: RecordId | null; label: string };

type UnknownRecord = Record<string, unknown>;

function record(value: unknown): UnknownRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};
}

function first(source: UnknownRecord, names: string[]): unknown {
  for (const name of names) if (source[name] !== undefined && source[name] !== null) return source[name];
  return undefined;
}

function savedVersionMarker(hit: UnknownRecord): boolean | null {
  const raw = first(hit, ["is_saved_version", "isSavedVersion"]);
  if (typeof raw === "boolean") return raw;
  if (raw === 1 || raw === "1" || raw === "true") return true;
  if (raw === 0 || raw === "0" || raw === "false") return false;
  const status = first(hit, ["record_status", "recordStatus", "hit_status", "hitStatus", "status"]);
  if (typeof status === "string") {
    const normalized = status.trim().toLowerCase();
    if (normalized === "saved_version") return true;
    if (["current", "active", "live"].includes(normalized)) return false;
  }
  return null;
}

export function assessSearchHit(value: unknown): SearchHitAssessment {
  const hit = record(value);
  const id = normalizeRecordId(first(hit, ["id", "record_id", "recordId", "row_id", "rowId"]));
  if (!id) return { kind: "stale", id: null, label: tr("dynamic-stale-unavailable") };

  const isSavedVersion = savedVersionMarker(hit);
  if (isSavedVersion === true) {
    const version = normalizeRecordVersion(first(hit, ["version", "row_version", "rowVersion", "version_number", "versionNumber", "saved_version", "savedVersion"]));
    return version
      ? { kind: "saved_version", id, version, label: tr("dynamic-saved-version", { version: version }) }
      : { kind: "stale", id, label: tr("dynamic-stale-unavailable") };
  }
  // A version is not evidence that a search hit is a saved version: current rows can
  // carry revision/version metadata too.
  return { kind: "current", id, label: tr("dynamic-current") };
}

export function extractSearchResponseRecordId(value: unknown): RecordId | null {
  const response = record(value);
  const row = record(response.row);
  const source = Object.keys(row).length ? row : response;
  const data = record(source.data);
  return normalizeRecordId(first(data, ["id", "record_id", "recordId", "row_id", "rowId"])
    ?? first(source, ["id", "record_id", "recordId", "row_id", "rowId"]));
}

export function responseMatchesSearchHit(value: unknown, expectedId: unknown): boolean {
  const normalizedExpected = normalizeRecordId(expectedId);
  return normalizedExpected !== null && extractSearchResponseRecordId(value) === normalizedExpected;
}
