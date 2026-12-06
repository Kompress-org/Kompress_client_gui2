export type RecordViewPreference = "form" | "split" | "grid";

export function recordViewStorageKey(owner: string, profile: string, table: string): string {
  return `record:viewMode:${owner}:${profile}:${table}`;
}

export function parseRecordViewPreference(raw: string | null | undefined): RecordViewPreference | null {
  if (raw === "form" || raw === "split" || raw === "grid") return raw;
  return null;
}

export function readRecordViewPreference(
  owner: string,
  profile: string,
  table: string,
  storage: Pick<Storage, "getItem"> | null | undefined = defaultStorage(),
): RecordViewPreference | null {
  if (!owner || !profile || !table || !storage) return null;
  try {
    return parseRecordViewPreference(storage.getItem(recordViewStorageKey(owner, profile, table)));
  } catch {
    return null;
  }
}

export function writeRecordViewPreference(
  owner: string,
  profile: string,
  table: string,
  view: RecordViewPreference,
  storage: Pick<Storage, "setItem"> | null | undefined = defaultStorage(),
): void {
  if (!owner || !profile || !table || !storage) return;
  try {
    storage.setItem(recordViewStorageKey(owner, profile, table), view);
  } catch {}
}

export function resolveInitialRecordView(input: {
  searchParam: string | null | undefined;
  stored: RecordViewPreference | null | undefined;
  isPhone: boolean;
  isWideDesktop: boolean;
}): RecordViewPreference {
  const explicit = parseRecordViewPreference(input.searchParam);
  if (input.isPhone) {
    if (explicit === "grid") return "grid";
    if (explicit === "form" || explicit === "split") return "form";
    return input.stored === "grid" ? "grid" : "form";
  }
  if (explicit) return explicit;
  if (input.stored) return input.stored;
  return input.isWideDesktop ? "split" : "form";
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
