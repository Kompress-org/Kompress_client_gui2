import type { DocumentEdition } from "./recordDocuments.ts";
import { invoiceIdentifier } from "./invoiceIdentity.ts";

export const DocumentState = { Draft: 1, Finalized: 2 } as const;

export type DocumentSource = {
  profile_name: string;
  table_name: string;
  record_id: string;
  row_version?: string | null;
  via?: {
    origin_index: number;
    links: { column_id: string; column_name: string }[];
    position_version: string;
  } | null;
};
export type DocumentSnapshot = {
  document_id: string;
  state: typeof DocumentState[keyof typeof DocumentState];
  template_version_id: string;
  version_number: number;
  document_version: number;
  draft_version: number;
  archive_entry_id?: string | null;
  invoice_xml?: { channel: string; xml_sha256: string; mapping_name: string; mapping_sha256: string } | null;
  history: DocumentEdition[];
  data_json: string;
  finalized_at?: string;
  source_records: DocumentSource[];
  updated_at: string;
  created_at: string;
};

export function readDocument(document: DocumentSnapshot) {
  if (document.state !== DocumentState.Draft && document.state !== DocumentState.Finalized) {
    throw new Error(`Invalid document state: ${String(document.state)}`);
  }
  return document;
}

export function documentStatus(document: DocumentSnapshot) {
  return document.state === DocumentState.Draft ? "draft" : "finalized";
}

// Opening a working draft updates the list's draft badge, while the list
// continues to describe the latest issued version, including its archive entry.
export function openedListEntry(listed: DocumentSnapshot, opened: DocumentSnapshot) {
  if (opened.state === DocumentState.Draft && opened.history.some((edition) => edition.finalized)) {
    return { ...listed, history: opened.history };
  }
  return opened;
}

export function documentTitle(document: DocumentSnapshot) {
  const identifier = invoiceIdentifier(document.data_json);
  return identifier || `#${document.document_id}`;
}

export function documentSourceKey(source: DocumentSource) {
  return JSON.stringify([source.profile_name, source.table_name, source.record_id, source.row_version,
    source.via?.origin_index, source.via?.links.map((link) => link.column_id), source.via?.position_version]);
}
