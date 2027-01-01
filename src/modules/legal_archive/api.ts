import { invoke } from "@/shared/api/transport";
import type { Int64 } from "@/shared/utils/int64";

/** As `EntryKind` of legal_archive.proto. */
export const EntryKind = { Any: 0, File: 1, Document: 2, Xml: 3 } as const;
export type SourceRecord = { table_name: string; record_id: Int64 };
export type Entry = { id: Int64; profile_name: string; kind: number; title: string; media_type: string; content: number[]; content_sha256: string;
  byte_size: Int64; search_text: string; source: SourceRecord | null; metadata_json: string; archived_by: string; archived_at: string;
  /** ISO `YYYY-MM-DD`; empty when unset. */
  retain_until: string };
export type StoreFile = { title: string; media_type: string; content: Uint8Array; search_text?: string; metadata_json?: string; retain_until?: string };
export type EntryPage = { entries: Entry[]; has_more: boolean; next_before_id: Int64 };
export type VerifyChainResult = { valid: boolean; verified_count: Int64; broken_entry_id: Int64 | null; detail: string };

export const legalArchiveApi = {
  archiveStoreFile: (profile_name: string, file: StoreFile) => invoke<Entry>("legal_archive_store_file", { payload: {
    profile_name, title: file.title, media_type: file.media_type, content: Array.from(file.content), source: null,
    search_text: file.search_text ?? "", metadata_json: file.metadata_json ?? "", retain_until: file.retain_until ?? "" } }),
  archiveStoreXml: (profile_name: string, mapping: string, record_id: Int64, title = "") =>
    invoke<Entry>("legal_archive_store_xml", { payload: { profile_name, mapping, record_id, title } }),
  archiveStoreDocument: (profileName: string, documentId: string, documentRevision: number) =>
    invoke<Entry>("legal_archive_store_document", { profileName, documentId, documentRevision }),
  archiveEntry: (profile_name: string, id: Int64) => invoke<Entry>("legal_archive_get", { payload: { profile_name, id } }),
  archiveEntries: (profile_name: string, kind: number, before_id: Int64 = "0", source: SourceRecord | null = null, query = "") =>
    invoke<EntryPage>("legal_archive_list", { payload: { profile_name, kind, before_id, limit: 100, source, query } }),
  archiveVerifyChain: (profile_name: string) => invoke<VerifyChainResult>("legal_archive_verify_chain", { payload: { profile_name } }),
};
