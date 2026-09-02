export const MAX_TABLE_NAME_LENGTH = 38;

export function hasValidTableNameSyntax(value: string): boolean {
  return value.length <= MAX_TABLE_NAME_LENGTH
    && /^[A-Za-z0-9](?:[A-Za-z0-9_-]*[A-Za-z0-9])?$/.test(value);
}

export function canonicalTableName(value: string): string {
  return value.toLowerCase();
}
