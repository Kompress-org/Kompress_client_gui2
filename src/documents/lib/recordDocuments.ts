import { permitsTable, type Permission } from "../../auth/authz.ts";
import { ConnectionErrorCode, grpcErrorCode } from "../../connection_management/recovery.ts";
import { enabledModulesInTree } from "../../modules/shared/modules.ts";
import { workspaceProfileNames, workspaceSharedProfile, type ProfileTree } from "../../workspace/workspaceCache.ts";
import type { DocumentSnapshot } from "./documentSnapshot.ts";

/** The profiles that can own documents, for a person who works in global. */
export function selectableDocumentProfiles(tree: ProfileTree | undefined): string[] {
  if (!tree) return [];
  const shared = workspaceSharedProfile(tree) || "global";
  return workspaceProfileNames(tree).filter(name => name !== shared && enabledModulesInTree(tree, name).includes("documents"));
}

/** Whether the document was made from a shared record. Shared records it only links to do not count. */
export function hasSharedSource(document: Pick<DocumentSnapshot, "source_records">, shared: string) {
  return !!shared && document.source_records[0]?.profile_name === shared;
}

// Documents belong to the profile that enabled a template. A shared record keeps its own identity,
// and its documents are those of the selected profile. In global there is none to choose without a switch.
export function documentProfile(tree: ProfileTree | undefined, source: string, active: string) {
  const shared = workspaceSharedProfile(tree) || "global";
  const owns = !!tree && active !== shared && workspaceProfileNames(tree).includes(active)
    && enabledModulesInTree(tree, active).includes("documents");
  return source && source !== shared ? source === active ? source : "" : owns ? active : "";
}

export function mayEditDocument(document: Pick<DocumentSnapshot, "source_records">, permissions: Permission[]) {
  const root = document.source_records[0];
  return !!root?.profile_name && permitsTable(permissions, root.profile_name, root.table_name, "update");
}

/** A permanent version of a document. */
export type IssuedVersion = {
  document_version: number;
  first_revision: number;
  /** The exact revision that was issued. Its output never changes. */
  issued_revision: number;
  template_version?: number | null;
};
/** Content that waits to be issued. Nobody has received its number yet. */
export type DocumentDraft = {
  prospective_version: number;
  first_revision: number;
  document_revision: number;
  /** Position among the revisions of this draft, from 1. */
  draft_revision: number;
};
export type DocumentVersions = { issued_versions: readonly IssuedVersion[]; draft?: DocumentDraft | null };

export function documentHistory({ issued_versions, draft }: DocumentVersions) {
  // The issued or the current revision stands for its version. Only earlier ones are listed below it.
  const earlier = (first: number, last: number) => Array.from({ length: last - first }, (_, index) => ({
    revision: last - index - 1,
    draft: last - first - index,
  }));
  const issued = issued_versions.map((version) => ({
    version: version.document_version,
    templateVersion: version.template_version ?? null,
    revision: version.issued_revision,
    draft: null,
    drafts: earlier(version.first_revision, version.issued_revision),
  })).reverse();
  return draft ? [{
    version: draft.prospective_version,
    templateVersion: null,
    revision: draft.document_revision,
    draft: draft.draft_revision,
    drafts: earlier(draft.first_revision, draft.document_revision),
  }, ...issued] : issued;
}

export type DocumentView = number | "draft";

export function activeDraft(document?: Pick<DocumentVersions, "draft"> | null) {
  return document?.draft?.document_revision;
}

// Refresh only the opened document. A changed LOOKUP can create the first
// pending draft without an edit to the source record itself.
export async function openDocumentView<T extends DocumentVersions & {
  document_revision: number;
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
  if (typeof view === "number") return document.document_revision === view ? document : null;
  if ((view === undefined || view === "draft") && canEdit(document)) {
    const draft = activeDraft(document);
    const keepIssue = view === undefined && document.document_revision !== draft;
    try {
      const working = await refresh(draft ?? document.document_revision);
      // Show a pending closure for review. Otherwise keep the issued content
      // and its own archive entry until the user explicitly opens the draft.
      if (keepIssue && working && activeDraft(working) === working.document_revision) {
        if (working.issue_closure) return working;
        return { ...document, issued_versions: working.issued_versions, draft: working.draft };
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
      const current = activeDraft(document);
      if (view === undefined && current !== undefined && document.document_revision !== current && canEdit(document)) {
        const winner = await read(current).catch((cause) => { onRefreshError?.(cause); return null; });
        if (winner?.document_revision === current && activeDraft(winner) === current && winner.issue_closure) return winner;
      }
    }
  }
  const draft = activeDraft(document);
  if (view === undefined || draft === undefined || draft === document.document_revision) return document;
  const snapshot = await read(draft);
  return snapshot?.document_revision === draft ? snapshot : null;
}

type DocumentStatus = "draft" | "issued";

export function documentListStatus(state: DocumentStatus, document?: Pick<DocumentVersions, "draft">) {
  const pendingDraft = state === "issued" && activeDraft(document) !== undefined;
  return {
    pendingDraft,
    matches: (filter: DocumentStatus) => state === filter || (filter === "draft" && pendingDraft),
  };
}

export function listView(
  state: DocumentStatus, document: Pick<DocumentVersions, "draft"> & { document_revision: number }, filter: DocumentStatus | "all",
): DocumentView {
  return state === "draft" || (filter === "draft" && activeDraft(document) !== undefined) ? "draft" : document.document_revision;
}

export function documentActions(document: DocumentVersions, revision: number, archived: boolean) {
  const draft = activeDraft(document);
  const latest = document.issued_versions.at(-1)?.issued_revision;
  const output = document.issued_versions.some((version) => version.issued_revision === revision);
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

export function documentRoute(profile: string, id: string) {
  return `/documents?${new URLSearchParams({ profile, document: id })}`;
}
