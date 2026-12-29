import type { RecordBuffer, WorkspaceState } from "../../workspace/store";
import type { RecordTab } from "../buffers";

type Editors = Pick<WorkspaceState, "recordBuffers" | "activeRecordBufferKey" | "recordPanes">;

/** The key that owns keyboard input and all editor keys sharing its place in the tab order. */
export type SharedTab = { key: number; members: number[] };

function savedRow(buffer: RecordBuffer): string | undefined {
  if (buffer.request || buffer.editingId !== undefined || buffer.gridEditId !== undefined
    || buffer.dirty || buffer.saving || buffer.saveError) return;
  const id = buffer.gridSelectedId ?? (buffer.newRecord ? undefined : buffer.id);
  if (!id) return;
  const version = buffer.gridSelectedId === undefined ? buffer.version : undefined;
  return JSON.stringify([buffer.profile, buffer.table, id, version, buffer.accountingContext]);
}

/** Each view keeps its editor and cursor. Identical saved views share the first
 * tab's position, with the focused editor as its target. A draft owns a tab
 * until save or discard. Each kept row still has its own place. */
export function recordTabLayout({ recordBuffers, activeRecordBufferKey, recordPanes }: Editors) {
  const saved = new Map<string, RecordBuffer[]>();
  const groups: RecordBuffer[][] = [];
  for (const buffer of recordBuffers) {
    const row = savedRow(buffer);
    const existing = row && saved.get(row);
    if (existing) existing.push(buffer);
    else {
      const group = [buffer];
      groups.push(group);
      if (row) saved.set(row, group);
    }
  }

  const visible = (buffer: RecordBuffer) => buffer.key === activeRecordBufferKey || recordPanes?.keys.includes(buffer.key);
  const shared: SharedTab[] = [];
  const unused: number[] = [];
  const buffers = groups.map((group) => {
    if (group.length === 1) return group[0];
    const target = group.find((buffer) => buffer.key === activeRecordBufferKey) ?? group.find(visible) ?? group[0];
    shared.push({ key: Number(target.key), members: group.map((buffer) => Number(buffer.key)) });
    for (const buffer of group) {
      if (buffer !== target && !visible(buffer) && !buffer.kept.length) unused.push(Number(buffer.key));
    }
    return target;
  });
  return { buffers, shared, unused };
}

export function recordTabs(places: readonly RecordTab[], shared: readonly SharedTab[]): readonly RecordTab[] {
  if (!shared.length) return places;
  return places.flatMap((place): RecordTab[] => {
    if (place.kind === "kept") return [place];
    const group = shared.find((tab) => tab.members.includes(place.key));
    if (!group) return [place];
    return place.key === group.members[0] ? [{ kind: "buffer", key: group.key }] : [];
  });
}

export function tabEditors(state: Editors, key: string): RecordBuffer[] {
  const shared = recordTabLayout(state).shared.find((tab) => tab.members.includes(Number(key)));
  return state.recordBuffers.filter((buffer) => shared ? shared.members.includes(Number(buffer.key)) : buffer.key === key);
}
