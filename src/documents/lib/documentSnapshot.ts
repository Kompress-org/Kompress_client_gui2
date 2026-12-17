import type { DocumentEdition } from "./recordDocuments.ts";
import { invoiceIdentifier } from "./invoiceIdentity.ts";

export const DocumentState = { Draft: 1, Finalized: 2 } as const;

export type DocumentSource = { profile_name: string; table_name: string; record_id: string; row_version?: string | null };
export type DocumentSnapshot = {
  document_id: string;
  state: typeof DocumentState[keyof typeof DocumentState];
  template_version_id: string;
  version_number: number;
  document_version: number;
  draft_version: number;
  archive_entry_id?: string | null;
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
  if (document.archive_entry_id) return "archived";
  return document.state === DocumentState.Draft ? "draft" : "finalized";
}

export function documentTitle(document: DocumentSnapshot) {
  const identifier = invoiceIdentifier(document.data_json);
  return identifier || `#${document.document_id}`;
}

export function documentSourceKey(source: DocumentSource) {
  return JSON.stringify([source.profile_name, source.table_name, source.record_id, source.row_version]);
}
