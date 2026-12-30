import { normalizeRecordId } from "../../records/lib/openExactRecord.ts";
import type { VersionMember } from "../../records/history/versions/versionGraph.ts";
import { DocumentState, documentSourceKey, type DocumentSnapshot, type DocumentSource } from "./documentSnapshot.ts";
import type { Template } from "../useDocumentPreview.ts";

export function sourceMember(source: DocumentSource, members: readonly Pick<VersionMember, "tableId" | "id">[]) {
  const index = source.member_index;
  if (index == null || !Number.isInteger(index) || !normalizeRecordId(source.record_id) ||
    !normalizeRecordId(source.table_def_id)) return;
  const member = members[index];
  if (member?.id === source.record_id && member.tableId === source.table_def_id) return index;
}

export function sourcePathLabel(source: DocumentSource, sources: readonly DocumentSource[]) {
  const via = source.via;
  if (!via) return null;
  const origin = sources[via.origin_index];
  if (!origin) return null;
  return [`${origin.table_name} #${origin.record_id}`, ...via.links.map((link) => link.column_name)].join(" › ");
}

// The server puts the root first. A record can contribute several captured values
// to one issue when different fields use copied and live references.
export function issueSources(document: DocumentSnapshot) {
  if (document.state !== DocumentState.Finalized) return null;
  const edition = document.history.find((entry) => entry.finalized
    && entry.last_revision === document.version_number && entry.document_version === document.document_version);
  const [root, ...others] = document.source_records;
  const groups = new Map<string, { profile: string; table: string; rows: DocumentSource[] }>();
  const seen = new Set(root ? [documentSourceKey(root)] : []);
  for (const row of others) {
    const identity = documentSourceKey(row);
    if (seen.has(identity)) continue;
    seen.add(identity);
    const key = JSON.stringify([row.profile_name, row.table_name]);
    let group = groups.get(key);
    if (!group) {
      group = { profile: row.profile_name, table: row.table_name, rows: [] };
      groups.set(key, group);
    }
    group.rows.push(row);
  }
  return { root, groups: [...groups.values()], templateVersion: edition?.template_version };
}

// The preview hook has already fetched this exact revision. Never replace
// an unavailable template with the current profile selection.
export function issuedTemplate(template: Template | undefined, id: string, version: number | null | undefined) {
  return template && normalizeRecordId(id) && template.id === id
    && template.version > 0 && template.version === version && template.source_code
    ? template : null;
}
