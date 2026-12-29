import type { RecordBuffer } from "@/workspace/store";

// A split reads the source field once. Moving the cursor needn't update every mounted tab.
const fields = new Map<string, string>();

export function rememberSplitField(key: string, field: string | undefined) {
  if (field) fields.set(key, field);
  else fields.delete(key);
}

export function splitFieldKey(key: string): string | undefined {
  return fields.get(key);
}

/** A cell owns its row even before the grid commits the first change. */
export function editingCurrentRow(buffer: RecordBuffer, id: string): boolean {
  return !!id && (buffer.editingId === id
    || ((buffer.dirty || buffer.saving) && (buffer.gridEditId ?? buffer.id) === id));
}

export function recordEditOwner(
  buffers: readonly RecordBuffer[], profile: string, table: string, id: string, exceptKey?: string,
): RecordBuffer | undefined {
  if (!id) return;
  // A link may use a local profile for the same global table opened directly in another tab.
  const owner = buffers.find(buffer =>
    buffer.profile === profile && buffer.table === table && buffer.ownerProfile && buffer.ownerProfile !== profile)?.ownerProfile ?? profile;
  return buffers.find(buffer =>
    buffer.key !== exceptKey && buffer.table === table && (buffer.profile === profile || (buffer.ownerProfile ?? buffer.profile) === owner)
    && (editingCurrentRow(buffer, id)
      || buffer.kept.some(({ row }) => row.kind === "record" && row.id === id)));
}
