import { documentSourceKey, type DocumentSource } from "../../documents/lib/documentSnapshot.ts";
import { canonicalTableName } from "../../tables/lib/tableNames.ts";
import { normalizeLinkStatus } from "../lib/linkedRowInfo.ts";
import type { CopiedField } from "../lib/copiedFields.ts";
import type { ResolvedLink } from "../lib/linkVersions.ts";
import { normalizeRecordId } from "../lib/openExactRecord.ts";
import type { SourcePath, SourcePoint } from "./timelineFields.ts";

export type SourceRecordTarget = SourcePoint & {
  via?: SourcePath;
  positionVersion?: string;
  copy?: { table: string; id: string; revision: string; field: CopiedField };
};
type SourceLink =
  | { status: "unavailable" | "restricted" }
  | { status: "saved"; target: SourceRecordTarget; issueSources: DocumentSource[] };

export function sourceRecordPath(path: SourceRecordTarget[], next: SourceRecordTarget) {
  const index = path.findIndex((step) => step.profile === next.profile && step.id === next.id
    && step.version === next.version && canonicalTableName(step.table) === canonicalTableName(next.table)
    && JSON.stringify(step.via) === JSON.stringify(next.via));
  return index < 0 ? [...path, next] : path.slice(0, index + 1);
}

export function sourceRecordLink(
  profile: string,
  table: string | null | undefined,
  value: unknown,
  link: ResolvedLink | undefined,
  sources: readonly DocumentSource[],
): SourceLink | null {
  if (!link && (!table || !value)) return null;
  const status = normalizeLinkStatus(link?.status);
  if (status === "restricted" || status === "unavailable") return { status };

  // Only the saved side of the link describes the record we are viewing.
  // The issue can also list another version of this row through a separate field.
  const id = normalizeRecordId(link?.id);
  const version = normalizeRecordId(link?.saved?.version);
  if (!table || !id || !version || normalizeRecordId(value) !== id) return { status: "unavailable" };
  const matches = sources.filter((row) => row.record_id === id
    && canonicalTableName(row.table_name) === canonicalTableName(table));
  const profiles = new Set(matches.map((row) => row.profile_name));
  const versions = new Set(matches.map((row) => normalizeRecordId(row.row_version)).filter((v): v is string => !!v));
  if (profiles.size > 1 || (matches.length && (!versions.size || !matches[0].profile_name.trim()))) {
    return { status: "unavailable" };
  }
  return {
    status: "saved",
    target: { profile: matches[0]?.profile_name ?? profile, table: matches[0]?.table_name ?? table, id, version },
    issueSources: versions.has(version) ? [] : [...new Map(matches
      .filter((row) => normalizeRecordId(row.row_version))
      .map((row) => [documentSourceKey(row), row])).values()],
  };
}
