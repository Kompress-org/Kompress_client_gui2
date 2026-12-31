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

export type DocumentView = number | "draft";

export function activeDraft(history: readonly DocumentEdition[] = []) {
  const head = history.at(-1);
  return head && !head.finalized ? head.last_revision : undefined;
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
  const draft = activeDraft(document.history);
  if (view === undefined || draft === undefined || draft === document.version_number) return document;
  const snapshot = await read(draft);
  return snapshot?.version_number === draft ? snapshot : null;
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

export function documentRoute(profile: string, id: string) {
  return `/documents?${new URLSearchParams({ profile, document: id })}`;
}
