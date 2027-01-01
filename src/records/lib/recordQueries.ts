import { QueryObserver } from "@tanstack/react-query";
import { recordsApi } from "@/records/api";
import { queryClient, type ServerRead } from "@/shared/api/queryClient";
import type { WorkspaceSession } from "@/workspace/workspaceCache";

/** What the neighbours belong to; a change in any part reads them again. */
export type AdjacentScope = { profile: string; table: string; navigationMode: "id" | "position"; dataRevision: number };
/** The shown row the neighbours are fetched from. */
export type AdjacentAnchor = { id: string; position: number };
export type AdjacentDirection = -1 | 1;
export type LinkScope = { profile: string; dataRevision: number; schemaRevision: number };

/** How long the form stays idle on a row before its neighbours are fetched. */
export const ADJACENT_PREFETCH_DELAY = 80;

const shownRecordsKey = (session: WorkspaceSession) => [...session.queryKey, "shownRecords"];

/** The row before or after `anchor`. */
export function adjacentRecord(session: WorkspaceSession, scope: AdjacentScope, anchor: AdjacentAnchor, direction: AdjacentDirection): ServerRead<any> {
  const { profile, table, navigationMode, dataRevision } = scope;
  return {
    queryKey: [...shownRecordsKey(session), "adjacent", profile, table, navigationMode, dataRevision, anchor.id, anchor.position, direction],
    queryFn: () => recordsApi.getAdjacentRecord(profile, table, anchor.id, direction, navigationMode, anchor.position),
    staleTime: Infinity,
    gcTime: 30_000,
  };
}

/** A record some link of a shown row points to. */
export function linkedRecord(session: WorkspaceSession, { profile, dataRevision, schemaRevision }: LinkScope, table: string, id: string): ServerRead<any> {
  return {
    queryKey: [...shownRecordsKey(session), "linked", profile, dataRevision, schemaRevision, table, id],
    queryFn: () => recordsApi.getRecord(profile, table, id),
    staleTime: Infinity,
    gcTime: 300_000,
  };
}

/** Fetches a row ahead and keeps it until the returned function is called, however long the person stays on the shown one. */
export function holdRecord(query: ServerRead<unknown>): () => void {
  return new QueryObserver(queryClient, query).subscribe(() => {});
}

/** After a write or a refresh, no neighbour or linked record read before it is shown again. */
export function dropShownRecords(session: WorkspaceSession): void {
  queryClient.removeQueries({ queryKey: shownRecordsKey(session) });
}
