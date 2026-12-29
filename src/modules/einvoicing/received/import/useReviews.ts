import { useCallback, useEffect, useMemo, useState } from "react";
import { translateError } from "@/i18n";
import { connectApi, type Connection } from "@/modules/connect_tables/api";
import { sourceState } from "@/modules/connect_tables/review/sourceState";
import { useConnections } from "@/modules/connect_tables/review/useConnections";
import { enabledModulesInTree } from "@/modules/shared/modules";
import { useWorkspace } from "@/workspace/store";
import { useModuleTree } from "@/workspace/useModuleConfiguration";
import { takesReceived } from "../../answers/ownTables";
import type { Facts, Review } from "./readiness";

async function readReviews(connections: Connection[], id: number): Promise<Review[]> {
  const found = await Promise.all(connections.map(async connection => {
    const { sources } = await connectApi.sources(connection.profile, connection.name, { ids: [id] });
    // A connection leaves out a document that does not meet its conditions.
    return sources.map(source => ({ connection, state: sourceState(source) }));
  }));
  return found.flat();
}

/** What the chosen year can do with one received record. An error is told apart from a missing setup. */
export function useReviews(year: string, record: string | null | undefined): Pick<Facts, "enabled" | "connections" | "reviews"> & { error?: string; retry: () => void } {
  const tree = useModuleTree(year);
  const enabled = tree && enabledModulesInTree(tree, year).includes("connect_tables");
  const { connections: all, error: listError, retry: readList } = useConnections(enabled ? year : "");
  const connections = useMemo(() => all?.filter(takesReceived), [all]);
  // Allow and bringing a line back change what is linked, but none of the ids.
  const revision = useWorkspace(state => state.recordDataRevision);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ connections: Connection[]; record: string; reviews?: Review[]; error?: string }>();
  useEffect(() => {
    if (!connections || !record) return;
    let active = true;
    void readReviews(connections, Number(record)).then(reviews => { if (active) setResult({ connections, record, reviews }); },
      // A review that is already open tells its own errors.
      cause => { if (active) setResult(last => last?.connections === connections && last.record === record && last.reviews
        ? last : { connections, record, error: translateError(cause) }); });
    return () => { active = false; };
  }, [connections, record, revision, attempt]);
  // The last answer stays until the next one is here, so the open review keeps its answers.
  const current = result && result.connections === connections && result.record === record ? result : undefined;
  const retry = useCallback(() => {
    setResult(undefined);
    if (listError) readList();
    else setAttempt(value => value + 1);
  }, [listError]);
  return { enabled, connections, reviews: current?.reviews, error: listError || current?.error, retry };
}
