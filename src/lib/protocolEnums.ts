export const ManagedTableKind = {
  Dynamic: 1,
  System: 2,
} as const;

export type ManagedTableKind = typeof ManagedTableKind[keyof typeof ManagedTableKind];

export function parseManagedTableKind(value: unknown): ManagedTableKind {
  switch (value) {
    case ManagedTableKind.Dynamic:
    case ManagedTableKind.System:
      return value;
    default:
      throw new Error(`Invalid managed table kind: ${String(value)}`);
  }
}

export const ImportBatchStatus = {
  Running: 1,
  Succeeded: 2,
  Failed: 3,
} as const;

export type ImportBatchStatus = typeof ImportBatchStatus[keyof typeof ImportBatchStatus];

export function parseImportBatchStatus(value: unknown): ImportBatchStatus {
  switch (value) {
    case ImportBatchStatus.Running:
    case ImportBatchStatus.Succeeded:
    case ImportBatchStatus.Failed:
      return value;
    default:
      throw new Error(`Invalid import batch status: ${String(value)}`);
  }
}
