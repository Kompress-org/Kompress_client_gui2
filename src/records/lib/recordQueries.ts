import { QueryObserver } from "@tanstack/react-query";
import { recordsApi } from "@/records/api";
import { queryClient, type ServerRead } from "@/shared/api/queryClient";
import type { WorkspaceSession } from "@/workspace/workspaceCache";

/** What the neighbours belong to; a change in any part reads them again. */
export type AdjacentScope = { shown: number; profile: string; table: string; navigationMode: "id" | "position"; dataRevision: number };
/** The shown row the neighbours are fetched from. */
export type AdjacentAnchor = { id: string; position: number };
export type AdjacentDirection = -1 | 1;
export type LinkScope = { shown: number; profile: string; dataRevision: number; schemaRevision: number };

/** How long the form stays idle on a row before its neighbours are fetched. */
export const ADJACENT_PREFETCH_DELAY = 80;

let sets = 0;

/**
 * Names the neighbours and linked records one editor reads from now on. It takes a new set when it opens and after a write or a
 * refresh, so nothing read before is shown again. A request on its way still answers whoever waits for it.
 */
export function newShownRecords(): number {
  return sets++;
}

/** The row before or after `anchor`. */
export function adjacentRecord(session: WorkspaceSession, scope: AdjacentScope, anchor: AdjacentAnchor, direction: AdjacentDirection): ServerRead<any> {
  const { shown, profile, table, navigationMode, dataRevision } = scope;
  return {
    queryKey: [...session.queryKey, "adjacentRecord", shown, profile, table, navigationMode, dataRevision, anchor.id, anchor.position, direction],
    queryFn: () => recordsApi.getAdjacentRecord(profile, table, anchor.id, direction, navigationMode, anchor.position),
    staleTime: Infinity,
    gcTime: 30_000,
  };
}

/** A record some link of a shown row points to. */
export function linkedRecord(session: WorkspaceSession, { shown, profile, dataRevision, schemaRevision }: LinkScope, table: string, id: string): ServerRead<any> {
  return {
    queryKey: [...session.queryKey, "linkedRecord", shown, profile, dataRevision, schemaRevision, table, id],
    queryFn: () => recordsApi.getRecord(profile, table, id),
    staleTime: Infinity,
    gcTime: 300_000,
  };
}

/** Fetches a row ahead and keeps it until the returned function is called, however long the person stays on the shown one. */
export function holdRecord(query: ServerRead<unknown>): () => void {
  return new QueryObserver(queryClient, { ...query, meta: { speculative: true } }).subscribe(() => {});
}
