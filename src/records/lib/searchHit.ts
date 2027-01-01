import { normalizeRecordId, type RecordId } from "./openExactRecord.ts";

export type SearchHitAssessment =
  | { kind: "current"; id: RecordId }
  | { kind: "stale"; id: RecordId | null };

type UnknownRecord = Record<string, unknown>;

function record(value: unknown): UnknownRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};
}

function first(source: UnknownRecord, names: string[]): unknown {
  for (const name of names) if (source[name] !== undefined && source[name] !== null) return source[name];
  return undefined;
}

/** The full-text search returns a page and no total, so only a full page can have another one behind it. */
export function mayHaveMoreHits(page: { hits: readonly unknown[] }, limit: number): boolean {
  return limit > 0 && page.hits.length >= limit;
}

export function assessSearchHit(value: unknown): SearchHitAssessment {
  const hit = record(value);
  const id = normalizeRecordId(first(hit, ["id", "record_id", "recordId", "row_id", "rowId"]));
  if (!id) return { kind: "stale", id: null };

  return { kind: "current", id };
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
