import { savedVersionTargetFromHit, type SavedVersionHistoryHit } from "./historyVersionTarget.ts";

export type HistoryPreviewField = {
  name: string;
  value: unknown;
};

export type HistoryPreviewPayload = {
  fields: HistoryPreviewField[];
  systemFields: HistoryPreviewField[];
  raw: unknown;
};

const SYSTEM_FIELDS = new Set(["id", "deleted", "row_revision", "rowRevision"]);

function recordValue(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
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
  return { fields, systemFields, raw: response };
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
