import type { CopiedField } from "../../lib/copiedFields.ts";
import type { LinkVersion, ResolvedLink } from "../../lib/linkVersions.ts";
import { normalizeLinkStatus } from "../../lib/linkedRowInfo.ts";
import { normalizeRecordId } from "../../lib/openExactRecord.ts";
import type { VersionMember } from "./versionGraph.ts";

function accepted(table: string, id: string, revision: string): VersionMember {
  return {
    table, tableId: table, id, revision, baseline: true, capturedAt: null, label: [],
    fields: [], metadata: {}, relations: [], includeMovements: false, movements: [],
    postings: [], overrides: [], calculations: [],
  };
}

// A resolved reference carries display strings and nested links keyed by alias.
// Never fill gaps from a current row or from another copy of the same record.
export function acceptedSources(table: string, link: ResolvedLink, copied: boolean): VersionMember[] {
  const members: VersionMember[] = [];
  if (normalizeLinkStatus(link.status) === "restricted") return members;
  function append(name: string, rawId: unknown, source?: LinkVersion | null): number | undefined {
    const id = normalizeRecordId(rawId);
    const revision = normalizeRecordId(source?.revision);
    if (!source || !id || !revision) return;
    const row = accepted(name, id, revision);
    const ownIndex = members.push(row) - 1;
    row.label = source.row_display_values;
    for (const [key, text] of Object.entries(source.data)) {
      if (["id", "row_revision", "row_version", "deleted"].includes(key)) continue;
      row.fields.push({ key, name: key, currentName: null, fieldType: "text", value: { Text: text }, unavailable: false });
    }
    for (const [column, child] of Object.entries(source.links ?? {})) {
      const index = append(column, child.data.id ?? source.data[column], child);
      if (index !== undefined) row.relations.push({ column, index, incoming: false, baseline: true, capturedAt: null });
    }
    return ownIndex;
  }
  append(table, link.id, link.baseline ?? (copied ? link.saved : null));
  return members;
}

export function copiedSource(field: CopiedField): VersionMember | undefined {
  const id = normalizeRecordId(field.source_id);
  const revision = normalizeRecordId(field.source_version);
  if (!id || !revision || !field.source_table || !field.copied ||
    (field.source_entry_id !== null && !normalizeRecordId(field.source_entry_id))) return;
  const row = accepted(field.source_table, id, revision);
  row.fields.push({
    key: field.column, name: field.column, currentName: null, fieldType: field.field_type,
    value: field.copied, unavailable: false,
  });
  return row;
}
