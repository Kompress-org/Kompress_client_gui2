import type { FormTableScript } from "../../records/lib/scripts.ts";

export type ProfileScriptTable = { profile: string; table: string };
export type ProfileScriptGroup = ProfileScriptTable & { scripts: FormTableScript[] };
export type ProfileScriptResult =
  | { kind: "loaded"; group: ProfileScriptGroup }
  | { kind: "failed"; table: ProfileScriptTable; cause: unknown };

export async function loadProfileScripts(
  tables: ProfileScriptTable[],
  load: (table: ProfileScriptTable) => Promise<FormTableScript[]>,
  onResult: (result: ProfileScriptResult) => void,
  isCurrent: () => boolean,
): Promise<void> {
  let next = 0;
  async function worker() {
    while (isCurrent() && next < tables.length) {
      const table = tables[next++];
      let result: ProfileScriptResult;
      try {
        result = { kind: "loaded", group: { ...table, scripts: await load(table) } };
      } catch (cause) {
        result = { kind: "failed", table, cause };
      }
      if (isCurrent()) onResult(result);
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, tables.length) }, () => worker()));
}

export function filterProfileScriptGroups(groups: ProfileScriptGroup[], search: string): ProfileScriptGroup[] {
  const query = search.trim().toLowerCase();
  return groups.map((group) => ({
    ...group,
    scripts: group.scripts.filter((script) => !query || [group.table, script.targetColumn, script.description, script.script]
      .some((value) => value.toLowerCase().includes(query))),
  })).filter((group) => group.scripts.length > 0);
}
