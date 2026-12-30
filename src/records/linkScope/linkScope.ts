import type { SearchField } from "@/records/api";
import { COMPANY_SOURCE_DIRECTORY, companyFieldDirectory, CompanySource } from "@/records/lib/companies";
import { normalizeRecordId } from "@/records/lib/openExactRecord";
import { clearDependentScriptFields, type FormTableScript } from "@/records/lib/scripts";
import { setFieldValue, type FormStateShape } from "@/records/lib/state";

type FormLinks = Pick<FormStateShape, "fields" | "values" | "linkDisplayMap">;

export function linkScope(form: FormLinks, dataKey: string): SearchField[] {
  const field = form.fields.find((item) => item.dataKey === dataKey);
  const conditions = (field?.linkConditions ?? []).flatMap(({ own_column, linked_column }) => {
    const parent = form.fields.findIndex((item) => item.dataKey === own_column);
    const value = normalizeRecordId(form.values[parent]);
    return value ? [{ kind: "column" as const, column: linked_column, value, exact: true, display: form.linkDisplayMap[parent] ?? value }] : [];
  });
  return [...conditions, ...registerScope(form, dataKey)];
}

/** The register chosen beside a company link. The server refuses a company from another one. */
function registerScope(form: FormLinks, dataKey: string): SearchField[] {
  const directory = companyFieldDirectory(form, dataKey);
  const source = Object.values(CompanySource).find((item) => COMPANY_SOURCE_DIRECTORY[item] === directory);
  if (source === undefined) return [];
  const register = form.fields.findIndex((item) => item.companySource?.linkColumn === dataKey);
  return [{ kind: "column", column: "source", value: String(source), exact: true, display: form.values[register] }];
}

function chosenRow(state: FormStateShape, index: number): Record<string, string> | undefined {
  const { dataKey } = state.fields[index];
  const id = normalizeRecordId(state.values[index]);
  const hydrated = state.hydratedLinkData?.[dataKey];
  if (hydrated && hydrated.id === id) return hydrated.data;
  const resolved = state.resolvedLinks?.[dataKey];
  return resolved && String(resolved.id) === id ? resolved.saved?.data : undefined;
}

// Only clear known mismatches on edit. The server checks unloaded choices on save.
export function clearLinksOutsideScope(state: FormStateShape, parent: number, scripts: FormTableScript[]): void {
  const own = state.fields[parent].dataKey;
  const id = normalizeRecordId(state.values[parent]);
  if (!id) return;
  state.fields.forEach((field, index) => {
    if (!field.linkConditions?.length || !state.values[index] || field.isComputed || state.serverOwnedFields.has(index)) return;
    const row = chosenRow(state, index);
    if (!row) return;
    const mismatch = field.linkConditions.some(({ own_column, linked_column }) =>
      own_column === own && Object.hasOwn(row, linked_column) && row[linked_column] !== id);
    if (!mismatch) return;
    setFieldValue(state, index, "", true);
    if (!state.values[index]) clearDependentScriptFields(state, index, scripts);
  });
}
