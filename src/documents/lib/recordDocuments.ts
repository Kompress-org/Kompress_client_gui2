import { canonicalTableName } from "../../tables/lib/tableNames.ts";

export type DocumentSourceRecord = {
  profile_name?: string;
  profileName?: string;
  table_name?: string;
  tableName?: string;
  record_id?: string | number;
  recordId?: string | number;
};

export type DocumentRecordLike = Record<string, unknown> & {
  document_id?: string | number;
  documentId?: string | number;
  id?: string | number;
  version_number?: string | number;
  versionNumber?: string | number;
  version?: string | number;
  row_version?: string | number;
  document_version?: number;
  draft_version?: number;
  archive_entry_id?: string | null;
  state?: number;
  finalized_at?: string | null;
  finalizedAt?: string | null;
  updated_at?: string | null;
  updatedAt?: string | null;
  created_at?: string | null;
  createdAt?: string | null;
  template_name?: string | null;
  templateName?: string | null;
  source_records?: DocumentSourceRecord[];
  sourceRecords?: DocumentSourceRecord[];
};

export type NormalizedRecordDocument = {
  id: string;
  version: number;
  state: "draft" | "finalized";
  timestamp: string;
  templateName: string;
  raw: DocumentRecordLike;
};

export function documentSourceRecords(doc: DocumentRecordLike): DocumentSourceRecord[] {
  const list = doc.source_records ?? doc.sourceRecords;
  return Array.isArray(list) ? list : [];
}

export function documentMatchesRecord(
  doc: DocumentRecordLike,
  profile: string,
  table: string,
  recordId: string,
): boolean {
  const expectedId = recordId.trim();
  const expectedTable = canonicalTableName(table);
  const expectedProfile = profile.trim();
  if (!expectedId || !expectedTable || !expectedProfile) return false;
  return documentSourceRecords(doc).some((source) => {
    const sourceProfile = String(source.profile_name ?? source.profileName ?? expectedProfile).trim();
    const sourceTable = canonicalTableName(String(source.table_name ?? source.tableName ?? ""));
    const sourceId = String(source.record_id ?? source.recordId ?? "").trim();
    return sourceProfile === expectedProfile && sourceTable === expectedTable && sourceId === expectedId;
  });
}

export function normalizeRecordDocument(doc: DocumentRecordLike): NormalizedRecordDocument | null {
  const rawId = doc.document_id ?? doc.documentId ?? doc.id;
  const id = rawId == null ? "" : String(rawId).trim();
  if (!id) return null;
  const versionRaw = Number(doc.version_number ?? doc.versionNumber ?? doc.version ?? doc.row_version ?? 1);
  const version = Number.isSafeInteger(versionRaw) && versionRaw > 0 ? versionRaw : 1;
  const finalized = Boolean(doc.finalized_at || doc.finalizedAt || doc.state === 2);
  const timestamp = String(doc.updated_at ?? doc.updatedAt ?? doc.created_at ?? doc.createdAt ?? "").trim();
  const templateName = String(doc.template_name ?? doc.templateName ?? "").trim();
  return {
    id,
    version,
    state: finalized ? "finalized" : "draft",
    timestamp,
    templateName,
    raw: doc,
  };
}

export function filterDocumentsForRecord(
  docs: readonly DocumentRecordLike[],
  profile: string,
  table: string,
  recordId: string,
): NormalizedRecordDocument[] {
  return docs
    .filter((doc) => documentMatchesRecord(doc, profile, table, recordId))
    .map(normalizeRecordDocument)
    .filter((doc): doc is NormalizedRecordDocument => doc !== null);
}

export function filterHistoryHitsForRecord<T extends Record<string, unknown>>(
  hits: readonly T[],
  recordId: string,
): T[] {
  const expected = recordId.trim();
  if (!expected) return [];
  return hits.filter((hit) => {
    const id = String(hit.id ?? hit.record_id ?? hit.recordId ?? hit.row_id ?? hit.rowId ?? "").trim();
    return id === expected;
  });
}

export type DocumentEdition = {
  document_version: number;
  first_revision: number;
  last_revision: number;
  finalized: boolean;
};

export function documentHistory(history: readonly DocumentEdition[]) {
  return history.slice().reverse().map((edition) => {
    // The last revision is the issued version or current draft. Show it only once.
    const earlier = edition.last_revision - edition.first_revision;
    return {
      version: edition.document_version,
      revision: edition.last_revision,
      draft: edition.finalized ? null : earlier + 1,
      drafts: Array.from({ length: earlier }, (_, index) => ({
        revision: edition.last_revision - index - 1,
        draft: earlier - index,
      })),
    };
  });
}

export function documentActions(history: readonly DocumentEdition[], revision: number, archived: boolean) {
  const head = history.at(-1);
  const current = head !== undefined && head.last_revision === revision && !archived;
  const issued = history.some((edition) => edition.last_revision === revision && edition.finalized);
  return {
    output: issued,
    edit: current && !head.finalized,
    discard: current && !head.finalized && head.document_version > 1,
    correct: current && issued,
  };
}

export function recordDocumentRoute(profile: string, table: string, id: string) {
  if (!profile || !table || !id) return "/documents?lookup=1";
  return `/documents?${new URLSearchParams({ lookup: "1", profile, table, record: id })}`;
}
