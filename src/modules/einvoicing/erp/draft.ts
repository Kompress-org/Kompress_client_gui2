import { adjustment, fieldSpec, groups, lineAdjustment, type Section } from "./standard/invoice.ts";
import { codeLists } from "./standard/peppol.ts";
export { groups };

export type Row = Record<string, string>;
export type Binding =
  | { kind: "manual" }
  | { kind: "constant"; value: string }
  | { kind: "column"; column: string; link?: string; translations?: [string, string][] };
export type Fields = Record<string, Binding>;
/** What the editor shows of a server-side invoice source. */
export type Mapping = {
  source: string;
  detail: string;
  owner: string;
  header: Fields;
  seller: Fields;
  buyer: Fields;
  references: Fields;
  payments: Fields;
  lines: Fields;
};
/** A draft being edited. Adjustments carry their kind as Charge "true" or "false". */
export type Invoice = {
  header: Row; seller: Row; buyer: Row; references: Row[]; payments: Row[]; lines: Row[]; adjustments: Row[];
  lineAdjustments: Row[][]; exemptionReason: string;
};
export type Column = { name: string; link_target?: string };
export type Columns = { direct: Column[]; linked: Record<string, Column[]> };
export type Group = keyof typeof groups;
export const groupNames = Object.keys(groups) as Group[];
export const inputs = { ...groups, adjustments: adjustment, line_adjustments: lineAdjustment };
export const required = Object.fromEntries((Object.keys(inputs) as Section[]).map(section =>
  [section, inputs[section].filter(field => fieldSpec(section, field).required)]
)) as Record<Section, string[]>;
export const dateFields = new Set(["Issue date", "Due date", "Tax point date", "Delivery date", "Original issue date"]);

function fixed(value: string): Binding { return { kind: "constant", value }; }
export function blankMapping(): Mapping {
  const localParty = () => ({ Country: fixed("SK") });
  return { source: "", detail: "", owner: "", seller: localParty(), buyer: localParty(),
    header: { "Currency code": fixed("EUR") }, references: {}, payments: {}, lines: {} };
}

// Only suggest fields already present in the Rok 2017 order profile.
// The operator still confirms the unit, tax treatment and price basis.
export function orderMapping(): Mapping {
  const m = blankMapping();
  m.source = "Zakazka";
  m.detail = "Tovar";
  m.owner = "C.Zakazky";
  m.header.Number = { kind: "column", column: "C.Faktury" };
  for (const [field, column] of Object.entries({
    Name: "Nazov", "Registration ID": "ICO", "Tax ID": "DIC", "VAT ID": "IC DPH",
    Street: "Ulica", City: "Mesto", "Postal code": "PSC", Country: "Stat",
  })) m.buyer[field] = { kind: "column", link: "Odberatel", column };
  for (const [field, column] of Object.entries({
    Item: "Tovar", Quantity: "PocetMJ", "Unit price": "JPC", "VAT rate": "DPH %",
  })) m.lines[field] = { kind: "column", column };
  return m;
}

// These two only guide the editor. The server checks a mapping when saving it.
export function validTranslations(pairs: [string, string][] | undefined, codes?: string) {
  const seen = new Set<string>();
  return (pairs ?? []).every(pair => {
    const [from, to] = pair.map(s => s.trim());
    if (!from || !to || seen.has(from) || (codes && codeLists[codes] && !codeLists[codes].has(to))) return false;
    seen.add(from);
    return true;
  });
}

export function validCurrency(binding?: Binding) {
  return binding?.kind === "column" || (binding?.kind === "constant" && codeLists.ISO4217.has(binding.value.trim()));
}
