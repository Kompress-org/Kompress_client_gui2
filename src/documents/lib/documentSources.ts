import { normalizeRecordId } from "../../records/lib/openExactRecord.ts";
import type { SourceRecordTarget } from "../../records/history/sourceRecord.ts";
import { DocumentState, documentSourceKey, type DocumentSnapshot, type DocumentSource } from "./documentSnapshot.ts";
import type { Template } from "../useDocumentPreview.ts";

export function sourceRecordTarget(source: DocumentSource): SourceRecordTarget | null {
  const id = normalizeRecordId(source.record_id);
  const version = normalizeRecordId(source.row_version);
  if (!id || !version || !source.profile_name?.trim() || !source.table_name?.trim()) return null;
  return { profile: source.profile_name, table: source.table_name, id, version };
}

// The server puts the root first. A record can contribute several versions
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
