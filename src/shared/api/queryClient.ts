import { hashKey, QueryClient, type QueryFilters, type QueryKey } from "@tanstack/react-query";

/** One cached server read: its key, how to ask, and how long the answer stays fresh and is kept once nobody uses it. */
export type ServerRead<T> = { queryKey: QueryKey; queryFn: () => Promise<T>; staleTime: number; gcTime: number };

/**
 * Every cached server read. The transport already repeats reads, waits out an outage and signs in again, so nothing here
 * retries or follows the browser's own idea of being online or focused. Callers compare answers by identity, so they are
 * kept exactly as received.
 */
export const queryClient = new QueryClient({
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

/** The cached answer while it is still fresh, without asking the server. */
export function freshAnswer<T>({ queryKey, staleTime }: ServerRead<T>): T | undefined {
  const cached = queryClient.getQueryCache().get<T>(hashKey(queryKey));
  return cached?.isStaleByTime(staleTime) ? undefined : cached?.state.data;
}
