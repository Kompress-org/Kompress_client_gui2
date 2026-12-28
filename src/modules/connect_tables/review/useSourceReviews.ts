import { useEffect, useMemo, useState } from "react";
import { useWorkspace } from "@/workspace/store";
import { useModuleTree } from "@/workspace/useModuleConfiguration";
import { workspaceSharedProfile } from "@/workspace/workspaceCache";
import { enabledModulesInTree } from "@/modules/shared/modules";
import { connectApi, type Connection } from "../api";
import { sourceState, type SourceState } from "./sourceState";
import { useConnections } from "./useConnections";

export function useReviewConnections(sourceProfile: string, table: string, active: boolean) {
  return useReviewSetup(sourceProfile, table, active).connections;
}

/** `pending` until it is known whether the selected year takes these records at all. */
export function useReviewSetup(sourceProfile: string, table: string, active: boolean) {
  const year = useWorkspace(state => state.selectedProfile);
  const tree = useModuleTree(year);
  const enabled = tree && enabledModulesInTree(tree, year).includes("connect_tables");
  const global = sourceProfile === workspaceSharedProfile(tree);
  const wanted = active && enabled && (global || sourceProfile === year);
  const { connections, error } = useConnections(wanted ? year : "");
  const matching = useMemo(() => connections?.filter(({ source }) => source.global === global && source.name === table) ?? [],
    [connections, global, table]);
  return { connections: matching, pending: active && (!tree || !!wanted && !connections && !error) };
}

type States = Map<string, SourceState | { kind: "unavailable" }>;
export type SourceReview = { connection: Connection; states: States };

const MAX_IDS = 500;

async function loadStates(connection: Connection, ids: string[]): Promise<SourceReview> {
  const states: States = new Map();
  const valid: number[] = [];
  for (const id of new Set(ids)) {
    const value = Number(id);
    if (Number.isSafeInteger(value) && value > 0) valid.push(value);
    else states.set(id, { kind: "unavailable" });
  }
  for (let start = 0; start < valid.length; start += MAX_IDS) {
    const batch = valid.slice(start, start + MAX_IDS);
    try {
      const { sources } = await connectApi.sources(connection.profile, connection.name, { ids: batch });
      for (const source of sources) states.set(String(source.id), sourceState(source));
    } catch {
      for (const id of batch) states.set(String(id), { kind: "unavailable" });
    }
  }
  return { connection, states };
}

export function useSourceReviews(sourceProfile: string, table: string, ids: string[]) {
  return useReviewStates(useReviewConnections(sourceProfile, table, ids.length > 0), ids);
}

export function useReviewStates(connections: Connection[], ids: string[]) {
  const [result, setResult] = useState<{ connections: Connection[]; ids: string[]; reviews: SourceReview[] }>();
  useEffect(() => {
    if (!connections.length || !ids.length) return;
    let active = true;
    void Promise.all(connections.map(connection => loadStates(connection, ids))).then(reviews => {
      if (active) setResult({ connections, ids, reviews });
    });
    return () => { active = false; };
  }, [connections, ids]);

  // A refresh can return exactly the same ids with different links.
  return result?.connections === connections && result.ids === ids ? result.reviews : [];
}
