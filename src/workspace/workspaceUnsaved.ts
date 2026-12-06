export type PendingRecordBuffer = { dirty: boolean; saving: boolean; kept: readonly unknown[] };

/** Kept rows count too: their edits live only in memory. */
export function pendingRecordBufferCount(buffers: readonly PendingRecordBuffer[]): number {
  return buffers.filter((buffer) => buffer.dirty || buffer.saving || buffer.kept.length > 0).length;
}

export function hasSavingRecordBuffer(buffers: readonly PendingRecordBuffer[]): boolean {
  return buffers.some((buffer) => buffer.saving);
}
