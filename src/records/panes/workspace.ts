import type { RecordBuffer } from "../../workspace/store";
import type { BuffersSnapshot } from "../buffers";
import { exactRecordTarget, type ExactRecordTarget } from "../lib/openExactRecord.ts";
import { splitFieldKey } from "./editing.ts";

export type RecordPaneDirection = "vertical" | "horizontal";
export type RecordPanes = { direction: RecordPaneDirection; keys: [string, string] };
export type RecordPaneTarget =
  | { kind: "record"; profile: string; table: string; id: string; version?: string }
  | { kind: "table"; profile: string; table: string }
  | { kind: "buffer"; key: string };

export type PaneDestination = { kind: "buffer"; key: number } | { kind: "table"; profile: string; table: string };

/** Match Tauri's selection while a click is waiting behind earlier buffer operations. */
export function selectRecordPane(panes: RecordPanes | null, active: string, key: string): RecordPanes | null {
  if (!panes || panes.keys.includes(key)) return panes;
  const [first, second] = panes.keys;
  return { direction: panes.direction, keys: first === active ? [key, second] : [first, key] };
}

/** Only show two visible editors. Replay later clicks in order so an older
 * snapshot never temporarily gives keyboard input back to the previous pane. */
export function recordPaneSelection(
  snapshot: BuffersSnapshot, profile: string, clicks: readonly string[],
): { recordPanes: RecordPanes | null; activeRecordBufferKey: string } {
  const visible = new Set(snapshot.buffers
    .filter((buffer) => buffer.profile === profile || buffer.profile === "global")
    .map((buffer) => String(buffer.key)));
  const panes = snapshot.panes;
  let recordPanes: RecordPanes | null = panes && panes.keys.every((key) => visible.has(String(key)))
    ? { direction: panes.direction, keys: [String(panes.keys[0]), String(panes.keys[1])] } : null;
  let activeRecordBufferKey = snapshot.active === null ? "" : String(snapshot.active);
  for (const key of clicks) {
    if (!visible.has(key)) continue;
    recordPanes = selectRecordPane(recordPanes, activeRecordBufferKey, key);
    activeRecordBufferKey = key;
  }
  return visible.has(activeRecordBufferKey)
    ? { recordPanes, activeRecordBufferKey } : { recordPanes: null, activeRecordBufferKey: "" };
}

/** A split starts with saved data. Drafts, requests with carry values and edit state stay with their owner. */
export function splitRecordSeed(source: RecordBuffer): Partial<RecordBuffer> {
  const request = source.request;
  const id = request?.kind === "new" ? undefined
    : request?.kind === "record" ? request.target.id
    : source.gridSelectedId || (source.gridEditId === "" || source.newRecord ? undefined : source.id);
  const version = request?.kind === "record" ? request.target.version : source.gridSelectedId ? undefined : source.version;
  const initialFieldKey = splitFieldKey(source.key);
  return {
    ...(id ? { id, version } : { newRecord: true }),
    ...(id && source.way?.id === id ? { way: source.way } : {}),
    ...(initialFieldKey ? { initialFieldKey } : {}),
    ...(source.ownerProfile ? { ownerProfile: source.ownerProfile } : {}),
    ...(source.accountingContext ? { accountingContext: source.accountingContext } : {}),
  };
}

export function showsRecord(buffer: RecordBuffer, target: ExactRecordTarget): boolean {
  if (buffer.profile !== target.profile || buffer.table !== target.table) return false;
  if (buffer.request) return buffer.request.kind === "record"
    && buffer.request.target.id === target.id && buffer.request.target.version === target.version;
  return buffer.gridSelectedId === undefined && buffer.id === target.id && buffer.version === target.version;
}

/** A different row or a carried new entry should not displace a live editor. */
export function protectedRecordBuffers(buffers: readonly RecordBuffer[], creating: boolean): number[] {
  return buffers.filter((buffer) => buffer.saving || buffer.dirty || buffer.editingId || buffer.request
    || (creating && buffer.kept.some(({ row }) => row.kind === "new"))).map((buffer) => Number(buffer.key));
}

type Beside = { destination: PaneDestination; seed: Partial<RecordBuffer>; exact?: ExactRecordTarget };

/** Reuse an existing target tab only when it can be shown as-is. Any other row
 * gets a fresh editor, leaving even a displaced sibling's draft mounted. */
export function recordBeside(
  buffers: readonly RecordBuffer[], source: string, profile: string, target: RecordPaneTarget,
): Beside | null {
  const visible = (owner: string) => owner === profile || owner === "global";
  if (target.kind === "buffer") {
    const buffer = buffers.find((candidate) => candidate.key === target.key);
    if (!buffer || !visible(buffer.profile)) return null;
    return { destination: { kind: "buffer", key: Number(buffer.key) }, seed: splitRecordSeed(buffer) };
  }
  if (!visible(target.profile) || !target.profile.trim() || !target.table.trim()) return null;
  const exact = target.kind === "record"
    ? exactRecordTarget(target.profile, target.table, target.id, target.version) : null;
  if (target.kind === "record" && !exact) return null;
  const existing = buffers.find((buffer) => buffer.key !== source
    && (exact ? showsRecord(buffer, exact) : buffer.profile === target.profile && buffer.table === target.table));
  const destination: PaneDestination = existing ? { kind: "buffer", key: Number(existing.key) }
    : { kind: "table", profile: target.profile, table: target.table };
  return exact ? { destination, seed: { id: exact.id, version: exact.version }, exact } : { destination, seed: {} };
}
