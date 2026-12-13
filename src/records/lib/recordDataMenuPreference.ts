export type PinnedLinkField = {
  linkColumn: string;
  sourceColumn: string;
};

export type PinnedLinkFieldsByTable = Record<string, PinnedLinkField[]>;

export const RECORD_DATA_MENU_EXPANDED_KEY = "record:dataMenuExpanded";
export const RECORD_DATA_MENU_PINS_KEY = "record:dataMenuPinnedLinkFields";

/** Stable storage key for a table's pinned Data Menu fields (matches form navigation path). */
export function dataMenuTableKey(ownerProfile: string, table: string): string {
  return `${ownerProfile}/${table}`;
}

export function parseDataMenuExpandedPreference(raw: string | null | undefined): boolean | null {
  if (raw === "true") return true;
  if (raw === "false") return false;
  return null;
}

export function readDataMenuExpandedPreference(
  storage: Pick<Storage, "getItem"> | null | undefined = defaultStorage(),
): boolean | null {
  if (!storage) return null;
  try {
    return parseDataMenuExpandedPreference(storage.getItem(RECORD_DATA_MENU_EXPANDED_KEY));
  } catch {
    return null;
  }
}

export function writeDataMenuExpandedPreference(
  expanded: boolean,
  storage: Pick<Storage, "setItem"> | null | undefined = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(RECORD_DATA_MENU_EXPANDED_KEY, String(expanded));
  } catch {}
}

export function parsePinnedLinkFields(raw: string | null | undefined): PinnedLinkFieldsByTable {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: PinnedLinkFieldsByTable = {};
    for (const [tableKey, entries] of Object.entries(parsed as Record<string, unknown>)) {
      if (!tableKey || !Array.isArray(entries)) continue;
      const seen = new Set<string>();
      const valid: PinnedLinkField[] = [];
      for (const entry of entries) {
        if (!entry || typeof entry !== "object") continue;
        const linkColumn = typeof (entry as PinnedLinkField).linkColumn === "string"
          ? (entry as PinnedLinkField).linkColumn.trim()
          : "";
        const sourceColumn = typeof (entry as PinnedLinkField).sourceColumn === "string"
          ? (entry as PinnedLinkField).sourceColumn.trim()
          : "";
        if (!linkColumn || !sourceColumn) continue;
        const id = `${linkColumn}\u0000${sourceColumn}`;
        if (seen.has(id)) continue;
        seen.add(id);
        valid.push({ linkColumn, sourceColumn });
      }
      if (valid.length > 0) out[tableKey] = valid;
    }
    return out;
  } catch {
    return {};
  }
}

export function readPinnedLinkFields(
  storage: Pick<Storage, "getItem"> | null | undefined = defaultStorage(),
): PinnedLinkFieldsByTable {
  if (!storage) return {};
  try {
    return parsePinnedLinkFields(storage.getItem(RECORD_DATA_MENU_PINS_KEY));
  } catch {
    return {};
  }
}

export function writePinnedLinkFields(
  pins: PinnedLinkFieldsByTable,
  storage: Pick<Storage, "setItem"> | null | undefined = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(RECORD_DATA_MENU_PINS_KEY, JSON.stringify(pins));
  } catch {}
}

export function isLinkFieldPinned(
  pins: readonly PinnedLinkField[] | undefined,
  linkColumn: string,
  sourceColumn: string,
): boolean {
  return !!pins?.some((pin) => pin.linkColumn === linkColumn && pin.sourceColumn === sourceColumn);
}

export function togglePinnedLinkFieldInList(
  pins: readonly PinnedLinkField[] | undefined,
  linkColumn: string,
  sourceColumn: string,
): PinnedLinkField[] {
  const current = pins ?? [];
  if (isLinkFieldPinned(current, linkColumn, sourceColumn)) {
    return current.filter((pin) => !(pin.linkColumn === linkColumn && pin.sourceColumn === sourceColumn));
  }
  return [...current, { linkColumn, sourceColumn }];
}

export function removePinnedLinkFieldFromList(
  pins: readonly PinnedLinkField[] | undefined,
  linkColumn: string,
  sourceColumn: string,
): PinnedLinkField[] {
  return (pins ?? []).filter((pin) => !(pin.linkColumn === linkColumn && pin.sourceColumn === sourceColumn));
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
