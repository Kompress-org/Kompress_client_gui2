export type RecordCommandError = {
  kind?: string;
  code?: string;
  message?: string;
  affected_profiles?: string[];
  args?: { table_name: string; input_column: string; calculation_column: string };
  changes?: unknown;
};

export function parseRecordCommandError(error: unknown): RecordCommandError | null {
  const object = typeof error === "object" && error !== null ? error as Record<string, unknown> : null;
  if (object && typeof object.kind === "string") return object as RecordCommandError;
  const raw = typeof error === "string" ? error : typeof object?.message === "string" ? object.message : "";
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return typeof parsed === "object" && parsed !== null ? parsed as RecordCommandError : null;
  } catch {
    return null;
  }
}

/** Only focus a field in the current record. The dependent calculation may live elsewhere. */
export function blockedRateField(error: RecordCommandError, table: string, fields: readonly { dataKey: string }[]) {
  if (error.kind !== "rate-dependency" || error.args?.table_name !== table) return -1;
  const { calculation_column, input_column } = error.args;
  const target = fields.findIndex(field => field.dataKey === calculation_column);
  return target >= 0 ? target : fields.findIndex(field => field.dataKey === input_column);
}
