import type { RecordBuffer } from "../../workspace/store";
import { wayAfterUpdate } from "../../workspace/way/way.ts";

export type RecordBufferUpdate = Partial<Pick<RecordBuffer,
  "id" | "version" | "label" | "dirty" | "ownerProfile" | "editingId" | "gridEditId" | "gridSelectedId"
  | "newRecord" | "saving" | "saveError" | "accountingContext" | "request" | "origin"
>>;

/** Zustand skips notifying subscribers only when the updater returns the original state. */
export function patchRecordBuffer(state: { recordBuffers: RecordBuffer[] }, key: string, update: RecordBufferUpdate) {
  const index = state.recordBuffers.findIndex((buffer) => buffer.key === key);
  if (index < 0) return state;
  const current = state.recordBuffers[index];
  const fields = Object.keys(update) as (keyof RecordBufferUpdate)[];
  if (fields.every((field) => Object.is(current[field], update[field]))) return state;

  const recordBuffers = state.recordBuffers.slice();
  recordBuffers[index] = { ...current, ...update };
  if (current.way) recordBuffers[index].way = wayAfterUpdate(current, update);
  return { recordBuffers };
}
