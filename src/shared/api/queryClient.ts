import { hashKey, QueryCache, QueryClient, type QueryFilters, type QueryKey } from "@tanstack/react-query";

/** One cached server read: its key, how to ask, and how long the answer stays fresh and is kept once nobody uses it. */
export type ServerRead<T> = {
  queryKey: QueryKey; queryFn: () => Promise<T>; staleTime: number; gcTime: number;
  /** A guess at what the person opens next. Nobody waits for it, so its failure is nobody's answer. */
  meta?: { speculative?: boolean };
};

/** Requests that were on their way when something was saved, so they may not know about it. */
const overtaken = new WeakSet<Promise<unknown>>();

/**
 * Every cached server read. The transport already repeats reads, waits out an outage and signs in again, so nothing here
 * retries or follows the browser's own idea of being online or focused. Callers compare answers by identity, so they are
 * kept exactly as received.
 */
export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onSettled: (_answer, _error, query) => { if (query.promise && overtaken.has(query.promise)) query.invalidate(); },
  }),
  defaultOptions: {
    queries: {
      retry: false, networkMode: "always", refetchOnWindowFocus: false, refetchOnReconnect: false, structuralSharing: false,
    },
  },
});

/** Marks matching reads out of date. One still on its way may have been answered before the change, so it is dropped. */
export function invalidateReads(filters: QueryFilters): void {
  void queryClient.cancelQueries(filters, { silent: true });
  void queryClient.invalidateQueries(filters);
}

/**
 * Marks matching reads out of date after a save, as often as rows are saved. One on its way still answers whoever waits for
 * it, but its answer is out of date at once. It is neither dropped nor asked again, so an import can not keep it from arriving.
 */
export function outdateReads(filters: QueryFilters): void {
  for (const { promise } of queryClient.getQueryCache().findAll(filters)) if (promise) overtaken.add(promise);
  void queryClient.invalidateQueries({ ...filters, refetchType: "none" });
}

/**
 * The request on its way for this read, when a new caller has to wait for it to end and look again instead of sharing its
 * outcome: it was overtaken by a save, or it is only a guess.
 */
export function unsharedRequest({ queryKey, meta }: ServerRead<unknown>): Promise<unknown> | undefined {
  const query = queryClient.getQueryCache().get(hashKey(queryKey));
  // A request that was just cancelled is no longer on its way, although its promise is still there for a moment.
  const request = query?.state.fetchStatus === "fetching" ? query.promise : undefined;
  return request && (overtaken.has(request) || (query?.meta?.speculative && !meta?.speculative)) ? request : undefined;
}

/** The cached answer while it is still fresh, without asking the server. */
export function freshAnswer<T>({ queryKey, staleTime }: ServerRead<T>): T | undefined {
  const cached = queryClient.getQueryCache().get<T>(hashKey(queryKey));
  return cached?.isStaleByTime(staleTime) ? undefined : cached?.state.data;
}
