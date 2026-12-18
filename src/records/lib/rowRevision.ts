import { normalizeRecordId } from "./openExactRecord.ts";

/** Exact decimal int64 on the JSON bridge. Zero is reserved for an unsaved or historical row. */
export type RowRevision = `${bigint}`;

export function requireRowRevision(value: unknown): RowRevision {
  const valid = normalizeRecordId(value);
  if (!valid) throw new RangeError("msg-the-latest-server-row-did-not-include-a-valid-revision");
  return valid as RowRevision;
}

export function readRowRevision(value: unknown): RowRevision {
  return value == null || value === "0" || value === 0 ? "0" : requireRowRevision(value);
}
