import { normalizeRecordId } from "./openExactRecord.ts";

export type RecordFilterHit = { id: string; position: number | null };
export type RecordFilterResult = { ids: string[]; totalCount: number; limited: boolean };

export function normalizeRecordFilterQuery(query: string): string {
  return query.trim().replace(/\s+/g, " ");
}

export type CarryFilterInput = {
  freeQuery: string;
  lockedValues: Record<string, string>;
};

export type ActiveRecordFilterSpec = {
  query: string;
  fields: Array<{ kind: "column"; column: string; value: string; exact: boolean; display?: string }>;
  lockedValues?: Record<string, string>;
};

export function activeRecordFilterFromCarry(filter: CarryFilterInput | null | undefined): ActiveRecordFilterSpec | null {
  if (!filter) return null;
  const query = normalizeRecordFilterQuery(filter.freeQuery);
  const lockedEntries = Object.entries(filter.lockedValues ?? {}).filter(([, value]) => value !== "");
  const fields = lockedEntries.map(([column, value]) => ({
    kind: "column" as const,
    column,
    value,
    exact: true,
  }));
  if (!query && fields.length === 0) return null;
  return {
    query,
    fields,
    ...(lockedEntries.length > 0 ? { lockedValues: Object.fromEntries(lockedEntries) } : {}),
  };
}

export function normalizeRecordFilterHits(response: unknown): RecordFilterHit[] {
  const value = response as any;
  const raw: any[] = Array.isArray(value) ? value : value?.hits ?? value?.results ?? [];
  const seen = new Set<string>();
  const hits: RecordFilterHit[] = [];
  for (const hit of raw) {
    const id = normalizeRecordId(hit?.id ?? hit?.record_id ?? hit?.recordId);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const position = Number(hit?.position);
    hits.push({ id, position: Number.isSafeInteger(position) && position > 0 ? position : null });
  }
  if (hits.length > 1 && hits.every((hit) => hit.position !== null)) {
    hits.sort((a, b) => (a.position as number) - (b.position as number));
  }
  return hits;
}

export function normalizeRecordFilterResponse(response: unknown, maxResults = Number.MAX_SAFE_INTEGER): RecordFilterResult {
  const value = response as any;
  const hits = normalizeRecordFilterHits(response);
  const rawTotal = Number(value?.total_count ?? value?.totalCount);
  const totalCount = Number.isSafeInteger(rawTotal) && rawTotal >= 0 ? rawTotal : hits.length;
  const limit = Number.isSafeInteger(maxResults) && maxResults >= 0 ? maxResults : Number.MAX_SAFE_INTEGER;
  const ids = hits.slice(0, limit).map((hit) => hit.id);
  return { ids, totalCount, limited: totalCount > ids.length };
}

export function filteredNavigationTarget(ids: readonly string[], currentId: string, direction: -1 | 1): string | null {
  if (ids.length === 0) return null;
  const index = ids.indexOf(currentId);
  if (index < 0) return direction < 0 ? ids[ids.length - 1] : ids[0];
  return ids[index + direction] ?? null;
}
