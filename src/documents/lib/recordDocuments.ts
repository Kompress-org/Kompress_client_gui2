import { permitsTable, type Permission } from "../../auth/authz.ts";
import { ConnectionErrorCode, grpcErrorCode } from "../../connection_management/recovery.ts";
import { canonicalTableName } from "../../tables/lib/tableNames.ts";
import { workspaceProfileNames, workspaceSharedProfile, workspaceTableName, type ProfileTree, type WorkspaceTable } from "../../workspace/workspaceCache.ts";
import type { DocumentSnapshot } from "./documentSnapshot.ts";

function documentsEnabled(tree: ProfileTree, profile: string) {
  const enabled = tree.enabled_modules;
  return !!enabled && Object.hasOwn(enabled, profile) && enabled[profile].module_ids.includes("documents");
}

/** The profiles that can own documents, for a person who works in global or in a profile without them. */
export function selectableDocumentProfiles(tree: ProfileTree | undefined): string[] {
  if (!tree) return [];
  const shared = workspaceSharedProfile(tree) || "global";
  return workspaceProfileNames(tree).filter(name => name !== shared && documentsEnabled(tree, name));
}

/** Whether the document was made from a shared record. Shared records it only links to do not count. */
export function hasSharedSource(document: Pick<DocumentSnapshot, "source_records">, shared: string) {
  return !!shared && document.source_records[0]?.profile_name === shared;
}

// Documents belong to the profile that enabled a template. A shared record keeps its own identity,
// and its documents are those of the selected profile. In global there is none to choose without a switch.
export function documentProfiles(tree: ProfileTree | undefined, source: string, active: string) {
  const shared = workspaceSharedProfile(tree) || "global";
  const owns = !!tree && active !== shared && workspaceProfileNames(tree).includes(active)
    && documentsEnabled(tree, active);
  const profile = source && source !== shared ? source === active ? source : "" : owns ? active : "";
  return { shared, profile };
}

export function documentSourceProfile(catalog: WorkspaceTable[] | undefined, profile: string, shared: string, table: string, fixedSource?: string) {
  const entries = catalog?.filter(item => canonicalTableName(workspaceTableName(item)) === canonicalTableName(table));
  // The attachment resolver uses the profile's own table ahead of a shared namesake.
  const entry = entries?.find(item => !item.global) ?? entries?.[0];
  if (!entry || !profile || !table) return "";
  const expected = entry.global ? shared : profile;
  if (fixedSource && expected !== fixedSource) return "";
  for (const owner of [entry.profile_name, entry.profileName]) {
    if (owner !== undefined && owner !== "" && owner !== expected) return "";
  }
  return expected;
}

export function mayEditDocument(document: Pick<DocumentSnapshot, "source_records">, permissions: Permission[]) {
  const root = document.source_records[0];
  return !!root?.profile_name && permitsTable(permissions, root.profile_name, root.table_name, "update");
}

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
  document_version?: number;
  draft_version?: number;
  history?: DocumentEdition[];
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
  const versionRaw = Number(doc.version_number ?? doc.versionNumber ?? doc.version ?? 1);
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
  template_version?: number | null;
};

export function documentHistory(history: readonly DocumentEdition[]) {
  return history.slice().reverse().map((edition) => {
    // The last revision is the issued version or current draft. Show it only once.
    const earlier = edition.last_revision - edition.first_revision;
    return {
      version: edition.document_version,
      templateVersion: edition.template_version ?? null,
      revision: edition.last_revision,
      draft: edition.finalized ? null : earlier + 1,
      drafts: Array.from({ length: earlier }, (_, index) => ({
        revision: edition.last_revision - index - 1,
        draft: earlier - index,
      })),
    };
  });
}

export type DocumentView = number | "draft" | { issue: number };

export function activeDraft(history: readonly DocumentEdition[] = []) {
  const head = history.at(-1);
  return head && !head.finalized ? head.last_revision : undefined;
}

// A saved doc_runs link pins an issue, while the snapshot API takes a revision.
export function documentRevision(history: readonly DocumentEdition[], view: DocumentView) {
  if (typeof view === "number") return view;
  if (view === "draft") return activeDraft(history);
  return history.find((edition) => edition.finalized && edition.document_version === view.issue)?.last_revision;
}

// Refresh only the opened document. A changed LOOKUP can create the first
// pending draft without an edit to the source record itself.
export async function openDocumentView<T extends {
  history: DocumentEdition[];
  version_number: number;
  issue_closure?: import("../api").IssueClosure;
}>(
  view: DocumentView | undefined,
  read: (revision?: number) => Promise<T | null>,
  canEdit: (document: T) => boolean,
  refresh: (revision: number) => Promise<T | null>,
  onRefreshError?: (cause: unknown) => void,
): Promise<T | null> {
  let document = await read(typeof view === "number" ? view : undefined);
  if (!document) return null;
  if (typeof view === "number") return document.version_number === view ? document : null;
  if ((view === undefined || view === "draft") && canEdit(document)) {
    const draft = activeDraft(document.history);
    const keepIssue = view === undefined && document.version_number !== draft;
    try {
      const working = await refresh(draft ?? document.version_number);
      // Show a pending closure for review. Otherwise keep the issued content
      // and its own archive entry until the user explicitly opens the draft.
      if (keepIssue && working && activeDraft(working.history) === working.version_number) {
        if (working.issue_closure) return working;
        return { ...document, history: working.history };
      }
      return working;
    } catch (cause) {
      // Another editor may have refreshed or issued this draft between requests.
      if (grpcErrorCode(cause) !== ConnectionErrorCode.Aborted) {
        if (!keepIssue) throw cause;
        onRefreshError?.(cause);
        return document;
      }
      document = await read();
      if (!document) return null;
      const current = activeDraft(document.history);
      if (view === undefined && current !== undefined && document.version_number !== current && canEdit(document)) {
        const winner = await read(current).catch((cause) => { onRefreshError?.(cause); return null; });
        if (winner?.version_number === current && activeDraft(winner.history) === current && winner.issue_closure) return winner;
      }
    }
  }
  if (view === undefined) return document;
  const revision = documentRevision(document.history, view);
  if (revision === undefined) return view === "draft" ? document : null;
  if (revision === document.version_number) return document;
  const snapshot = await read(revision);
  return snapshot?.version_number === revision ? snapshot : null;
}

type DocumentStatus = "draft" | "finalized";

export function documentListStatus(state: DocumentStatus, history?: readonly DocumentEdition[]) {
  const pendingDraft = state === "finalized" && activeDraft(history) !== undefined;
  return {
    pendingDraft,
    matches: (filter: DocumentStatus) => state === filter || (filter === "draft" && pendingDraft),
  };
}

export function listView(state: DocumentStatus, revision: number, history: readonly DocumentEdition[], filter: DocumentStatus | "all"): DocumentView {
  return state === "draft" || (filter === "draft" && activeDraft(history) !== undefined) ? "draft" : revision;
}

// Only the first source owns the run. A linked row with the same ID cannot identify it.
export function recordDocumentForTemplate(docs: readonly DocumentRecordLike[], profile: string, table: string, record: string, templateVersion: string) {
  const matches = docs.filter(doc => {
    const root = documentSourceRecords(doc)[0];
    return !!root && root.profile_name === profile && root.table_name === table && root.record_id === record
      && !!templateVersion && doc.template_version_id === templateVersion;
  });
  if (matches.length !== 1) return;
  return normalizeRecordDocument(matches[0]) ?? undefined;
}

export function documentActions(history: readonly DocumentEdition[], revision: number, archived: boolean) {
  const draft = activeDraft(history);
  const issued = history.filter((edition) => edition.finalized);
  const latest = issued.at(-1)?.last_revision;
  const output = issued.some((edition) => edition.last_revision === revision);
  return {
    output,
    issue: revision === draft,
    applyTemplate: revision === (draft ?? latest),
    archive: output && !archived,
    historical: revision !== latest && revision !== draft,
    openDraft: draft !== undefined && revision !== draft,
    openIssued: latest !== undefined && revision !== latest,
  };
}

export function recordDocumentRoute(profile: string, table: string, id: string) {
  if (!profile || !table || !id) return "/documents?lookup=1";
  if (canonicalTableName(table) === "doc_runs") {
    const params = new URLSearchParams({ profile, document: id });
    return `/documents?${params}`;
  }
  return `/documents?${new URLSearchParams({ lookup: "1", profile, table, record: id })}`;
}
