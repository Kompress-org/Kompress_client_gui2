import { parseCompanyDirectory, type CompanyDirectory } from "./companies.ts";
import type { FieldDefinition } from "./state.ts";

export const ValueSourceKind = { Table: 1, Manual: 2, Company: 3 } as const;
export type ValueSourceOption =
  | { kind: typeof ValueSourceKind.Table; value: string; table: string; column: string; linkColumn: string; displayColumns: string[]; displayTypes: string[] }
  | { kind: typeof ValueSourceKind.Manual; value: string }
  | { kind: typeof ValueSourceKind.Company; value: string; directory: CompanyDirectory };

export function parseValueSourceOptions(options: unknown, tables: any[] = []): ValueSourceOption[] {
  if (!Array.isArray(options)) throw new Error("Invalid value source options");
  const values = new Set<string>();
  const tablesSeen = new Set<string>();
  let manualSeen = false;
  const directories = new Set<CompanyDirectory>();
  return options.map<ValueSourceOption>((option) => {
    if (!option || typeof option.value !== "string" || !option.value || values.has(option.value)) throw new Error("Invalid value source option");
    values.add(option.value);
    if (option.kind === ValueSourceKind.Company) {
      const directory = parseCompanyDirectory(option.directory);
      if (directory === undefined || directories.has(directory)) throw new Error("Invalid company value source");
      directories.add(directory);
      return { kind: ValueSourceKind.Company, value: option.value, directory };
    }
    if (option.kind === ValueSourceKind.Manual) {
      if (manualSeen) throw new Error("Duplicate manual value source");
      manualSeen = true;
      return { kind: ValueSourceKind.Manual, value: option.value };
    }
    if (option.kind !== ValueSourceKind.Table || [option.table, option.column, option.link_column].some((value) => typeof value !== "string" || !value)) throw new Error("Invalid table value source");
    if (tablesSeen.has(option.table)) throw new Error("Duplicate table value source");
    tablesSeen.add(option.table);
    const target = tables.find((table) => table.name === option.table);
    const displayColumns: string[] = target?.row_display_columns ?? [];
    return { kind: ValueSourceKind.Table, value: option.value, table: option.table, column: option.column,
      linkColumn: option.link_column, displayColumns, displayTypes: displayColumns.map((name) => target?.columns?.find((column: any) => column.name === name)?.field_type ?? "text") };
  });
}

export function selectedValueSource(fields: readonly FieldDefinition[], field: FieldDefinition, read: (key: string) => string): ValueSourceOption | undefined {
  if (!field.sourcedBy) return undefined;
  return fields.find((candidate) => candidate.dataKey === field.sourcedBy)?.valueSource?.options.find((option) => option.value === read(field.sourcedBy!));
}

export function sourcedValueUsesOrdinaryInput(fields: readonly FieldDefinition[], field: FieldDefinition, read: (key: string) => string): boolean {
  const selector = fields.find((candidate) => candidate.dataKey === field.sourcedBy);
  return !field.sourcedBy || selector?.valueSource?.options.some((option) => option.kind === ValueSourceKind.Company) === true
    || selectedValueSource(fields, field, read)?.kind === ValueSourceKind.Manual;
}

// Apply only to ordinary record writes. Imports retain their stored snapshots.
export function applySourcedValuePayload(fields: readonly FieldDefinition[], read: (key: string) => string, payload: Record<string, unknown>, links?: Record<string, { id: string | number; saved?: { version: string | number } | null }>): void {
  for (const field of fields) {
    if (!field.sourcedBy) continue;
    const selector = fields.find((candidate) => candidate.dataKey === field.sourcedBy);
    if (selector?.valueSource?.options.some((option) => option.kind === ValueSourceKind.Company)) continue;
    const source = selectedValueSource(fields, field, read);
    if (source?.kind === ValueSourceKind.Table) delete payload[field.dataKey];
    else payload[field.dataKey] = source ? read(field.dataKey) : "";
    for (const option of selector?.valueSource?.options ?? []) {
      if (option.kind !== ValueSourceKind.Table) continue;
      if (source === option) {
        const link = links?.[option.linkColumn];
        payload[option.linkColumn] = link?.saved && String(link.id) === read(option.linkColumn)
          ? { id: read(option.linkColumn), version: link.saved.version } : read(option.linkColumn);
      }
      else if (source) delete payload[option.linkColumn];
      else payload[option.linkColumn] = "";
    }
  }
}

export function clearSourcedDependents(fields: readonly FieldDefinition[], selector: FieldDefinition, write: (key: string) => void): void {
  if (!selector.valueSource) return;
  for (const field of fields) if (field.sourcedBy === selector.dataKey) write(field.dataKey);
  for (const option of selector.valueSource.options) if (option.kind === ValueSourceKind.Table) write(option.linkColumn);
}


export function orderSourcedValueFields(input: FieldDefinition[]): FieldDefinition[] {
  const fields = [...input];
  for (const output of fields.filter((field) => field.sourcedBy)) {
    const selector = fields.find((field) => field.dataKey === output.sourcedBy);
    if (!selector) throw new Error("Missing value source selector");
    fields.splice(fields.indexOf(selector), 1);
    fields.splice(fields.indexOf(output), 0, selector);
  }
  return [...fields.filter((field) => !field.hiddenFromForms), ...fields.filter((field) => field.hiddenFromForms)];
}
