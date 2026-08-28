const MAX_I64 = 9223372036854775807n;

export type RecordId = string;

export type ExactRecordTarget = {
  profile: string;
  table: string;
  id: RecordId;
  version?: number;
};

export type RecordNavigationBounds = { current: number; total: number };

function navigationObject(response: unknown): Record<string, unknown> | null {
  if (!response || typeof response !== "object") return null;
  const value = response as Record<string, unknown>;
  const row = value.row && typeof value.row === "object" ? value.row as Record<string, unknown> : null;
  const navigation = value.navigation ?? row?.navigation;
  return navigation && typeof navigation === "object" ? navigation as Record<string, unknown> : null;
}

export function navigationBoundsFromResponse(response: unknown): RecordNavigationBounds | null {
  const navigation = navigationObject(response);
  const current = Number(navigation?.current);
  const total = Number(navigation?.total);
  if (!Number.isSafeInteger(current) || current < 0 || !Number.isSafeInteger(total) || total < 0) return null;
  return { current, total };
}

export function isLegacyNavigationLookupError(error: unknown): boolean {
  const object = typeof error === "object" && error !== null ? error as Record<string, unknown> : null;
  const message = typeof error === "string" ? error : typeof object?.message === "string" ? object.message : String(error);
  return message.includes("GetTableDataForNavigation failed") && message.includes("Position must be at least 1");
}

export function adjacentRecordNavigation(
  response: unknown,
  input: {
    mode: "id" | "position";
    direction: -1 | 1;
    previous: RecordNavigationBounds;
    recordId: RecordId;
  },
): RecordNavigationBounds {
  const supplied = navigationBoundsFromResponse(response);
  if (supplied) return supplied;

  if (input.mode === "id") {
    const numericId = Number(input.recordId);
    if (!Number.isSafeInteger(numericId) || numericId < 1) return input.previous;
    return { current: numericId, total: Math.max(input.previous.total, numericId) };
  }

  const lastPosition = Math.max(input.previous.total, 1);
  return {
    current: Math.min(lastPosition, Math.max(1, input.previous.current + input.direction)),
    total: input.previous.total,
  };
}

export function directRecordNumber(query: string): RecordId | null {
  const match = query.trim().match(/^:([1-9]\d*)$/);
  return match ? normalizeRecordId(match[1]) : null;
}

export function recordIdFromResponse(response: unknown): RecordId | null {
  if (!response || typeof response !== "object") return null;
  const value = response as Record<string, unknown>;
  const data = value.data && typeof value.data === "object" ? value.data as Record<string, unknown> : null;
  const row = value.row && typeof value.row === "object" ? value.row as Record<string, unknown> : null;
  const rowData = row?.data && typeof row.data === "object" ? row.data as Record<string, unknown> : null;
  return normalizeRecordId(value.resolved_id ?? value.resolvedId ?? data?.id ?? rowData?.id ?? row?.id ?? value.id ?? value.record_id ?? value.recordId);
}

export function normalizeRecordVersion(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function normalizeRecordId(value: unknown): RecordId | null {
  const raw = typeof value === "string"
    ? value.trim()
    : typeof value === "number" && Number.isSafeInteger(value)
      ? String(value)
      : "";
  if (!/^[1-9]\d*$/.test(raw)) return null;
  try {
    const parsed = BigInt(raw);
    return parsed <= MAX_I64 ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function exactRecordTarget(profile: string, table: string, id: unknown, version?: unknown): ExactRecordTarget | null {
  const normalizedId = normalizeRecordId(id);
  if (!profile.trim() || !table.trim() || !normalizedId) return null;
  if (version !== undefined) {
    const normalizedVersion = normalizeRecordVersion(version);
    if (!normalizedVersion) return null;
    return { profile, table, id: normalizedId, version: normalizedVersion };
  }
  return { profile, table, id: normalizedId };
}

export function takeExactRecordTarget(
  pending: ExactRecordTarget | null,
  profile: string,
  table: string,
): { id: RecordId | null; pending: null } {
  const matches = pending?.profile === profile && pending.table === table;
  return { id: matches ? pending.id : null, pending: null };
}

export function exactRecordNavigation(
  id: RecordId,
  mode: "id" | "position",
  navigation: { current?: unknown; total?: unknown } | null | undefined,
  fallbackTotal: number,
): { current: number; total: number; positionKnown: boolean } {
  const suppliedCurrent = Number(navigation?.current);
  const suppliedTotal = Number(navigation?.total);
  const total = Number.isFinite(suppliedTotal) && suppliedTotal >= 0 ? suppliedTotal : fallbackTotal;

  const numericId = Number(id);
  const currentId = Number.isSafeInteger(numericId) ? numericId : 0;
  if (mode === "id") return { current: currentId, total: Math.max(total, currentId), positionKnown: true };
  if (Number.isFinite(suppliedCurrent) && suppliedCurrent > 0) {
    return { current: suppliedCurrent, total, positionKnown: true };
  }
  return { current: 0, total, positionKnown: false };
}
