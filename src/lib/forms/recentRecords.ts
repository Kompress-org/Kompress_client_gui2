import { translate as tr } from "@/i18n";
import { exactRecordTarget, normalizeRecordId, type ExactRecordTarget } from "./openExactRecord.ts";

export const RECENT_RECORD_LIMIT = 8;
export const RECENT_RECORD_STORAGE_LIMIT = 64 * 1024;

function identity(target: ExactRecordTarget): string {
  return tr("ui-profile-table-id-value4-2", { profile: target.profile, table: target.table, id: target.id, value4: target.version ?? "current" });
}

export function normalizeRecentRecords(value: unknown): ExactRecordTarget[] {
  if (!Array.isArray(value)) return [];
  const result: ExactRecordTarget[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as Record<string, unknown>;
    const target = exactRecordTarget(
      typeof candidate.profile === "string" ? candidate.profile : "",
      typeof candidate.table === "string" ? candidate.table : "",
      candidate.id,
      Object.prototype.hasOwnProperty.call(candidate, "version") ? candidate.version : undefined,
    );
    if (!target) continue;
    const key = identity(target);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(target);
    if (result.length === RECENT_RECORD_LIMIT) break;
  }
  return result;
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

export function exactResponseMatchesTarget(response: unknown, target: ExactRecordTarget): boolean {
  if (!response || typeof response !== "object") return false;
  const outer = response as Record<string, unknown>;
  const row = outer.row && typeof outer.row === "object" ? outer.row as Record<string, unknown> : outer;
  const data = row.data && typeof row.data === "object"
    ? row.data as Record<string, unknown>
    : outer.data && typeof outer.data === "object"
      ? outer.data as Record<string, unknown>
      : row;
  return normalizeRecordId(data.id ?? row.id) === target.id;
}
