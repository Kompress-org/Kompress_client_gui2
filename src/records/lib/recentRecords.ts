import { exactRecordTarget, normalizeRecordId, normalizeRecordVersion, type ExactRecordTarget } from "./openExactRecord.ts";

export const RECENT_RECORD_LIMIT = 8;
export const RECENT_RECORD_TOTAL_LIMIT = 64;
export const RECENT_RECORD_STORAGE_LIMIT = 64 * 1024;

function identity(target: ExactRecordTarget): string {
  return `${target.profile}\0${target.table}\0${target.id}\0${target.version ?? "current"}`;
}

export function normalizeRecentRecords(value: unknown): ExactRecordTarget[] {
  if (!Array.isArray(value)) return [];
  const result: ExactRecordTarget[] = [];
  const seen = new Set<string>();
  const countByProfile = new Map<string, number>();
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as Record<string, unknown>;
    const target = exactRecordTarget(
      typeof candidate.profile === "string" ? candidate.profile : "",
      typeof candidate.table === "string" ? candidate.table : "",
      candidate.id,
      Object.prototype.hasOwnProperty.call(candidate, "version") ? candidate.version : undefined,
      typeof candidate.label === "string" ? candidate.label : undefined,
    );
    if (!target) continue;
    const key = identity(target);
    if (seen.has(key)) continue;
    const profileCount = countByProfile.get(target.profile) ?? 0;
    if (profileCount >= RECENT_RECORD_LIMIT) continue;
    seen.add(key);
    countByProfile.set(target.profile, profileCount + 1);
    result.push(target);
    if (result.length === RECENT_RECORD_TOTAL_LIMIT) break;
  }
  return result;
}

export function recentRecordsForProfile(
  records: readonly ExactRecordTarget[],
  profile: string,
  limit = RECENT_RECORD_LIMIT,
): ExactRecordTarget[] {
  const selected = profile.trim();
  if (!selected || limit <= 0) return [];
  const result: ExactRecordTarget[] = [];
  for (const target of records) {
    if (target.profile !== selected) continue;
    result.push(target);
    if (result.length === limit) break;
  }
  return result;
}

export function recordDisplayLabel(input: {
  rowDisplayValues?: unknown;
  fieldValues?: ReadonlyArray<{ key?: string; value?: string; display?: string; isComputed?: boolean; isChild?: boolean }>;
  maxParts?: number;
}): string {
  const maxParts = input.maxParts ?? 2;
  if (Array.isArray(input.rowDisplayValues)) {
    const parts = input.rowDisplayValues
      .map((part) => (part == null ? "" : String(part).trim()))
      .filter(Boolean);
    if (parts.length > 0) return parts.slice(0, maxParts).join(" · ").slice(0, 120);
  }
  if (Array.isArray(input.fieldValues)) {
    const parts: string[] = [];
    for (const field of input.fieldValues) {
      if (field.isChild) continue;
      const key = (field.key ?? "").toLowerCase();
      if (key === "id" || key === "row_revision" || key.startsWith("__")) continue;
      const text = (field.display ?? field.value ?? "").trim();
      if (!text || text === "—" || text === "none") continue;
      parts.push(text);
      if (parts.length >= maxParts) break;
    }
    if (parts.length > 0) return parts.join(" · ").slice(0, 120);
  }
  return "";
}

export function parseRecentRecords(raw: string | null): ExactRecordTarget[] {
  if (!raw || raw.length > RECENT_RECORD_STORAGE_LIMIT) return [];
  try {
    return normalizeRecentRecords(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function rememberRecentRecord(current: readonly ExactRecordTarget[], reopened: ExactRecordTarget): ExactRecordTarget[] {
  return normalizeRecentRecords([reopened, ...current]);
}

export function reconcileRecentRecords(
  current: readonly ExactRecordTarget[],
  availableProfiles: ReadonlySet<string>,
  availableTablesByProfile: ReadonlyMap<string, ReadonlySet<string>>,
): ExactRecordTarget[] {
  return normalizeRecentRecords(current.filter((target) => {
    if (!availableProfiles.has(target.profile)) return false;
    const availableTables = availableTablesByProfile.get(target.profile);
    // Keep the entry when its catalog could not be loaded. A transient backend or
    // permission error is not evidence that the table was removed.
    return !availableTables || availableTables.has(target.table);
  }));
}

export function exactResponseMatchesTarget(response: unknown, target: ExactRecordTarget): boolean {
  if (!response || typeof response !== "object") return false;
  const outer = response as Record<string, unknown>;
  const row = outer.row && typeof outer.row === "object" ? outer.row as Record<string, unknown> : outer;
  const data = row.data && typeof row.data === "object"
    ? row.data as Record<string, unknown>
    : outer.data && typeof outer.data === "object"
      ? outer.data as Record<string, unknown>
      : row;
  return normalizeRecordId(data.id ?? row.id) === target.id
    && (target.version === undefined || normalizeRecordVersion(row.row_version ?? outer.row_version) === target.version);
}
