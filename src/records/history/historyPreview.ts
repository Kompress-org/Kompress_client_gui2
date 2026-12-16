import { savedVersionTargetFromHit, type SavedVersionHistoryHit } from "./historyVersionTarget.ts";
import { normalizeRecordId } from "../lib/openExactRecord.ts";

export type SavedChild = { id: string; version: string };
export type SavedChildGroup = {
  table: string;
  column: string;
  rows: (SavedChild | null)[];
};

export type HistoryPreviewField = {
  name: string;
  value: unknown;
};

export type HistoryPreviewPayload = {
  fields: HistoryPreviewField[];
  systemFields: HistoryPreviewField[];
  ownedChildren: SavedChildGroup[] | null;
  raw: unknown;
};

const SYSTEM_FIELDS = new Set(["id", "deleted", "row_revision", "rowRevision"]);

function recordValue(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

/** Only the version envelope records membership. A missing group is never a count of zero. */
export function savedChildGroups(response: unknown): SavedChildGroup[] | null {
  const direct = recordValue(response);
  const row = recordValue(direct?.row) ?? direct;
  const groups = recordValue(row?.owned_children)?.groups;
  if (!Array.isArray(groups)) return null;
  const result: SavedChildGroup[] = [];
  for (const raw of groups) {
    const group = recordValue(raw);
    if (!group || typeof group.table_name !== "string" || !group.table_name.trim()
      || typeof group.link_column !== "string" || !Array.isArray(group.rows)) return null;
    const rows = group.rows.map((item: unknown) => {
      const child = recordValue(item);
      const id = normalizeRecordId(child?.id);
      const version = normalizeRecordId(child?.version);
      return id && version ? { id, version } : null;
    });
    result.push({ table: group.table_name, column: group.link_column, rows });
  }
  return result;
}

export function savedChildCount(groups: SavedChildGroup[] | null, reference: { table: string; column: string }): number | undefined {
  return groups?.find((group) => group.table === reference.table && group.column === reference.column)?.rows.length;
}

export function savedChildPreview(response: unknown, pin: SavedChild): HistoryPreviewPayload | null {
  const direct = recordValue(response);
  const row = recordValue(direct?.row) ?? direct;
  const data = recordValue(row?.data);
  if (normalizeRecordId(data?.id) !== pin.id || normalizeRecordId(row?.row_version) !== pin.version) return null;
  return normalizeHistoryPreview(response);
}

export function normalizeHistoryPreview(response: unknown): HistoryPreviewPayload | null {
  const direct = recordValue(response);
  if (!direct) return null;

  const row = recordValue(direct.row);
  const payload = recordValue(row?.data) ?? recordValue(direct.data) ?? row ?? direct;
  if (!payload) return null;

  const fields: HistoryPreviewField[] = [];
  const systemFields: HistoryPreviewField[] = [];
  for (const [name, value] of Object.entries(payload)) {
    (SYSTEM_FIELDS.has(name) ? systemFields : fields).push({ name, value });
  }
  const payloadNames = new Set(systemFields.map(({ name }) => name));
  for (const container of [row, direct]) {
    if (!container || container === payload) continue;
    for (const [name, value] of Object.entries(container)) {
      if (SYSTEM_FIELDS.has(name) && !payloadNames.has(name)) {
        systemFields.push({ name, value });
        payloadNames.add(name);
      }
    }
  }
  return { fields, systemFields, ownedChildren: savedChildGroups(response), raw: response };
}

export function historyPreviewValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  return String(value);
}

export function hasValidSavedVersionMetadata(
  hit: SavedVersionHistoryHit,
  fallbackProfile: string,
  fallbackTable: string,
): boolean {
  return savedVersionTargetFromHit(hit, fallbackProfile, fallbackTable) !== null;
}
