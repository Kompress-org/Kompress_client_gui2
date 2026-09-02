export const MAX_TABLE_NAME_BYTES = 63;

export function hasValidTableNameSyntax(value: string): boolean {
  return value.length > 0
    && value === value.trim()
    && new TextEncoder().encode(value).length <= MAX_TABLE_NAME_BYTES;
}

export function canonicalTableName(value: string): string {
  return value.toLowerCase();
}
