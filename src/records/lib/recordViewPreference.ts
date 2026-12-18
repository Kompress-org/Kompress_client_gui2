export type RecordViewPreference = "form" | "split" | "grid";
export type DataMenuField = { column: string; linkColumn?: string };
export type DataMenuPreference = { order: DataMenuField[]; hidden: DataMenuField[] };
export type DataMenuPreferences = Record<string, DataMenuPreference>;

export const RECORD_VIEW_STORAGE_KEY = "record:viewMode";
export const RECORD_INSPECTOR_STORAGE_KEY = "record:inspectorOpen";
const DATA_MENUS_STORAGE_KEY = "record:dataMenus";

export function dataMenuKey(serverId: string, userId: string, profile: string, table: string): string {
  return JSON.stringify([serverId, userId, profile, table]);
}

export function fieldKey(field: DataMenuField): string {
  return JSON.stringify([field.linkColumn, field.column]);
}

export function parseRecordViewPreference(raw: string | null | undefined): RecordViewPreference | null {
  if (raw === "form" || raw === "split" || raw === "grid") return raw;
  return null;
}

export function readRecordViewPreference(
  storage: Pick<Storage, "getItem"> | null | undefined = defaultStorage(),
): RecordViewPreference | null {
  if (!storage) return null;
  try {
    return parseRecordViewPreference(storage.getItem(RECORD_VIEW_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function writeRecordViewPreference(
  view: RecordViewPreference,
  storage: Pick<Storage, "setItem"> | null | undefined = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(RECORD_VIEW_STORAGE_KEY, view);
  } catch {}
}

export function parseRecordInspectorPreference(raw: string | null | undefined): boolean | null {
  if (raw === "true") return true;
  if (raw === "false") return false;
  return null;
}

export function readRecordInspectorPreference(
  storage: Pick<Storage, "getItem"> | null | undefined = defaultStorage(),
): boolean | null {
  if (!storage) return null;
  try {
    return parseRecordInspectorPreference(storage.getItem(RECORD_INSPECTOR_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function writeRecordInspectorPreference(
  open: boolean,
  storage: Pick<Storage, "setItem"> | null | undefined = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(RECORD_INSPECTOR_STORAGE_KEY, String(open));
  } catch {}
}

export function resolveInitialRecordView(input: {
  searchParam: string | null | undefined;
  stored: RecordViewPreference | null | undefined;
  isPhone: boolean;
}): RecordViewPreference {
  const explicit = parseRecordViewPreference(input.searchParam);
  if (input.isPhone) {
    if (explicit === "grid") return "grid";
    if (explicit === "form" || explicit === "split") return "form";
    return input.stored === "grid" ? "grid" : "form";
  }
  if (explicit) return explicit;
  if (input.stored) return input.stored;
  return "form";
}

export function resolveInitialInspectorOpen(input: {
  stored: boolean | null | undefined;
  isPhone: boolean;
}): boolean {
  if (input.isPhone) return false;
  return input.stored ?? false;
}

function readFields(items: unknown): DataMenuField[] {
  const valid = new Map<string, DataMenuField>();
  if (Array.isArray(items)) {
    for (const item of items) {
      if (typeof item?.column !== "string" || !item.column.trim()) continue;
      const { column, linkColumn } = item;
      if (linkColumn !== undefined && (typeof linkColumn !== "string" || !linkColumn.trim())) continue;
      valid.set(fieldKey(item), linkColumn ? { column, linkColumn } : { column });
    }
  }
  return [...valid.values()];
}

export function readDataMenus(storage: Pick<Storage, "getItem"> | null | undefined = defaultStorage()): DataMenuPreferences {
  const menus: DataMenuPreferences = {};
  try {
    const parsed = JSON.parse(storage?.getItem(DATA_MENUS_STORAGE_KEY) ?? "{}");
    for (const [key, value] of Object.entries(parsed)) {
      if (!value || typeof value !== "object" || !("order" in value) || !("hidden" in value)) continue;
      const hidden = readFields(value.hidden);
      const excluded = new Set(hidden.map(fieldKey));
      const order = readFields(value.order).filter((field) => !excluded.has(fieldKey(field)));
      if (hidden.length || order.length) menus[key] = { order, hidden };
    }
  } catch {}
  return menus;
}

export function writeDataMenus(menus: DataMenuPreferences, storage: Pick<Storage, "setItem"> | null | undefined = defaultStorage()): void {
  try { storage?.setItem(DATA_MENUS_STORAGE_KEY, JSON.stringify(menus)); } catch {}
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
