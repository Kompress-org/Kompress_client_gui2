export type RecordViewPreference = "form" | "split" | "grid";
export type PinnedLinkField = { linkColumn: string; sourceColumn: string };
export type PinnedLinkFieldsByTable = Record<string, PinnedLinkField[]>;

export const RECORD_VIEW_STORAGE_KEY = "record:viewMode";
export const RECORD_INSPECTOR_STORAGE_KEY = "record:inspectorOpen";
export const RECORD_PINNED_LINKS_STORAGE_KEY = "record:pinnedLinkFields";

export function pinnedTableKey(ownerProfile: string, table: string): string {
  return `${ownerProfile}/${table}`;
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

export function parsePinnedLinkFields(raw: string | null | undefined): PinnedLinkFieldsByTable {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: PinnedLinkFieldsByTable = {};
    for (const [key, list] of Object.entries(parsed as Record<string, unknown>)) {
      if (!key || !Array.isArray(list)) continue;
      const seen = new Set<string>();
      const valid: PinnedLinkField[] = [];
      for (const item of list) {
        if (!item || typeof item !== "object") continue;
        const linkColumn = typeof (item as PinnedLinkField).linkColumn === "string" ? (item as PinnedLinkField).linkColumn.trim() : "";
        const sourceColumn = typeof (item as PinnedLinkField).sourceColumn === "string" ? (item as PinnedLinkField).sourceColumn.trim() : "";
        const id = `${linkColumn}\u0000${sourceColumn}`;
        if (!linkColumn || !sourceColumn || seen.has(id)) continue;
        seen.add(id);
        valid.push({ linkColumn, sourceColumn });
      }
      if (valid.length > 0) out[key] = valid;
    }
    return out;
  } catch {
    return {};
  }
}

export function readPinnedLinkFields(storage: Pick<Storage, "getItem"> | null | undefined = defaultStorage()): PinnedLinkFieldsByTable {
  try { return storage ? parsePinnedLinkFields(storage.getItem(RECORD_PINNED_LINKS_STORAGE_KEY)) : {}; } catch { return {}; }
}

export function writePinnedLinkFields(pins: PinnedLinkFieldsByTable, storage: Pick<Storage, "setItem"> | null | undefined = defaultStorage()): void {
  try { storage?.setItem(RECORD_PINNED_LINKS_STORAGE_KEY, JSON.stringify(pins)); } catch {}
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
