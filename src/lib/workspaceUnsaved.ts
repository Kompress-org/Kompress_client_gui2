export type PendingRecordBuffer = { dirty: boolean; saving: boolean };

export function pendingRecordBufferCount(buffers: readonly PendingRecordBuffer[]): number {
  return buffers.filter((buffer) => buffer.dirty || buffer.saving).length;
}

export function hasSavingRecordBuffer(buffers: readonly PendingRecordBuffer[]): boolean {
  return buffers.some((buffer) => buffer.saving);
}
