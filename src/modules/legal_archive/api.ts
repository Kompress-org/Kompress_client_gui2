/** As `EntryKind` of legal_archive.proto. */
export const EntryKind = { Any: 0, File: 1, Document: 2, Xml: 3 } as const;
export type SourceRecord = { table_name: string; record_id: number };
export type Entry = { id: number; profile_name: string; kind: number; title: string; media_type: string; content: number[]; content_sha256: string;
  byte_size: number; search_text: string; source: SourceRecord | null; metadata_json: string; archived_by: string; archived_at: string;
  /** ISO `YYYY-MM-DD`; empty when unset. */
  retain_until: string };
export type StoreFile = { title: string; media_type: string; content: Uint8Array; source?: SourceRecord; search_text?: string; metadata_json?: string; retain_until?: string };
export type EntryPage = { entries: Entry[]; has_more: boolean; next_before_id: number };
export type VerifyChainResult = { valid: boolean; verified_count: number; broken_entry_id: number | null; detail: string };

export function legalArchiveApi(invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T>) {
  return {
    archiveStoreFile: (profile_name: string, file: StoreFile) => invoke<Entry>("legal_archive_store_file", { payload: {
      profile_name, title: file.title, media_type: file.media_type, content: Array.from(file.content), source: file.source ?? null,
      search_text: file.search_text ?? "", metadata_json: file.metadata_json ?? "", retain_until: file.retain_until ?? "" } }),
    archiveStoreXml: (profile_name: string, mapping: string, record_id: number, title = "") =>
      invoke<Entry>("legal_archive_store_xml", { payload: { profile_name, mapping, record_id, title } }),
    archiveStoreDocument: (profile_name: string, document_id: number, expected_version_number: number, rendered_output: Uint8Array = new Uint8Array(), renderer_version = "", title = "", search_text = "", retain_until = "") =>
      invoke<Entry>("legal_archive_store_document", { payload: { profile_name, document_id, expected_version_number, rendered_output: Array.from(rendered_output), renderer_version, title, search_text, retain_until } }),
    archiveEntry: (profile_name: string, id: number) => invoke<Entry>("legal_archive_get", { payload: { profile_name, id } }),
    archiveEntries: (profile_name: string, kind: number, before_id = 0, source: SourceRecord | null = null, query = "") =>
      invoke<EntryPage>("legal_archive_list", { payload: { profile_name, kind, before_id, limit: 100, source, query } }),
    archiveVerifyChain: (profile_name: string) => invoke<VerifyChainResult>("legal_archive_verify_chain", { payload: { profile_name } }),
  };
}
