// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";

export type Entry = {
  id: Int64;
  profile_name: string;
  kind: EntryKind;
  title: string;
  media_type: string;
  content: number[];
  content_sha256: string;
  byte_size: Int64;
  search_text: string;
  source: SourceRecord | null;
  metadata_json: string;
  archived_by: string;
  archived_at: string;
  retain_until: string;
};

export const EntryKind = { Unspecified: 0, File: 1, Document: 2, Xml: 3 } as const;
export type EntryKind = (typeof EntryKind)[keyof typeof EntryKind];

export type GetEntryRequest = {
  profile_name: string;
  id: Int64;
};

export type ListEntriesRequestInput = {
  profile_name: string;
  source?: SourceRecord | null;
  kind: EntryKind;
  limit: number;
  before_id: Int64;
  query?: string;
};

export type ListEntriesResponse = {
  entries: Entry[];
  has_more: boolean;
  next_before_id: Int64;
};

export type SourceRecord = {
  table_name: string;
  record_id: Int64;
};

export type StoreXmlRequestInput = {
  profile_name: string;
  mapping: string;
  record_id: Int64;
  title: string;
  retain_until?: string;
};

export type VerifyChainRequest = {
  profile_name: string;
};

export type VerifyChainResponse = {
  valid: boolean;
  verified_count: Int64;
  broken_entry_id: Int64 | null;
  detail: string;
};
