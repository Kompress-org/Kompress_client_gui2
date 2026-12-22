import { blueprintImportSummary, type BlueprintImportAction } from "../../tables/lib/blueprintImportPlan.ts";
import { LinkMode } from "../../tables/lib/linkMode.ts";
import type { Preset } from "./api.ts";

export function presetRenderer(name: string) {
  switch (name) {
    case "sk-efaktura-peppol-bis3": return "typst";
    case "sk-efaktura-peppol-bis3-text": return "text";
  }
}

export function conflictingRenderer(name: string, modules: string[]) {
  const renderer = presetRenderer(name);
  if (renderer === "typst" && modules.includes("documents_text")) return "Text (TXT)";
  if (renderer === "text" && modules.includes("documents_typst")) return "Typst (PDF)";
}

export function presetConflicts(actions: BlueprintImportAction[], blueprint: unknown, profile: string) {
  return blueprintImportSummary(actions, blueprint, profile).conflicts
    .map(({ resource, detail }) => [resource, detail].filter(Boolean).join(" · ")).join("\n");
}

// The issue operation compares the exact compiler version with the one that
// produced the PDF. Plan and import the same blueprint on this workstation.
export async function presetBlueprint(preset: Preset, compiler: () => Promise<string>) {
  if (presetRenderer(preset.name) !== "typst") return preset.blueprint_json;
  const setup = JSON.parse(preset.blueprint_json);
  const version = await compiler();
  for (const template of setup.profile.documents_typst.templates) template.renderer_version = version;
  return JSON.stringify(setup);
}

export type PresetColumn = {
  name: string; field_type: string; currency?: string; link_target?: string | null; link_mode?: LinkMode; linked_value?: unknown;
};
export type PresetTable = {
  name: string; columns: PresetColumn[]; table_kind?: number; global?: boolean; column_behaviors?: Record<string, { system?: boolean }>;
};

// PresetLineRole and PresetBuyerRole in einvoicing.proto.
export const LineRole = {
  Item: 1, Quantity: 2, Unit: 3, UnitCode: 4, UnitPrice: 5, Amount: 6, Rate: 7, Category: 8, Number: 9,
} as const;
export const lineFields = [
  { role: LineRole.Number, label: "einvoicing-preset-number", names: ["line id", "line number", "číslo", "číslo riadka", "poradie", "pč", "sorszám"] },
  { role: LineRole.Item, label: "einvoicing-preset-item", names: ["item", "name", "názov", "název", "položka", "tovar", "megnevezés"] },
  { role: LineRole.Quantity, label: "single-entry-quantity", names: ["quantity", "qty", "pmj", "množstvo", "množství", "mennyiség"] },
  { role: LineRole.Unit, label: "single-entry-unit", names: ["unit", "mj", "jednotka", "merná jednotka", "mértékegység"] },
  { role: LineRole.UnitCode, label: "einvoicing-preset-unit-code", names: ["unit code", "kód mj", "kód jednotky", "egységkód"] },
  { role: LineRole.UnitPrice, label: "inbox-unit-price", names: ["unit price", "jpc", "jednotková cena", "egységár"] },
  { role: LineRole.Amount, label: "einvoicing-preset-amount", names: ["line amount", "pc", "suma bez dph", "cena bez dph", "nettó összeg"] },
  { role: LineRole.Rate, label: "einvoicing-preset-rate", names: ["vat rate", "dph %", "sadzba dph", "sazba dph", "áfakulcs"] },
  { role: LineRole.Category, label: "einvoicing-preset-category", names: ["vat category", "kategória", "kategória dph", "kategorie dph", "áfakategória"] },
] as const;
export const buyerFields = [
  { role: 1, label: "registry-field-name", names: ["name", "buyer name", "firma", "obchodné meno", "odberateľ", "cégnév"] },
  { role: 2, label: "registry-field-street", names: ["street", "ulica", "ulice", "utca"] },
  { role: 3, label: "registry-field-city", names: ["city", "mesto", "město", "obec", "város"] },
  { role: 4, label: "registry-field-postal-code", names: ["postal code", "zip", "psč", "irányítószám"] },
  { role: 5, label: "registry-field-country-code", names: ["country code", "kód krajiny", "kód země", "országkód"] },
  { role: 6, label: "registry-field-registration-number", names: ["registration id", "ičo", "cégjegyzékszám"] },
  { role: 7, label: "registry-field-tax-id", names: ["tax id", "dič", "adószám"] },
  { role: 8, label: "registry-field-vat-id", names: ["vat id", "ič dph", "közösségi adószám"] },
  { role: 9, label: "einvoicing-preset-address", names: ["electronic address", "elektronická adresa", "peppol id", "elektronikus cím"] },
  { role: 10, label: "einvoicing-preset-order", names: ["order reference", "objednávka", "číslo objednávky", "rendelésszám"] },
] as const;

// What stands in for a column that was not chosen.
export const emptyLine: Partial<Record<LineRole, string>> = {
  [LineRole.Number]: "einvoicing-preset-number-auto",
  [LineRole.UnitCode]: "einvoicing-preset-unit-code-default",
  [LineRole.Category]: "einvoicing-preset-category-create",
};

export type LineRole = typeof lineFields[number]["role"];
type BuyerRole = typeof buyerFields[number]["role"];
export type PresetRows = {
  lines_table: string; parent_link: string;
  lines: { role: LineRole; column: string }[];
  buyer: { role: BuyerRole; column: string; link_column: string }[];
};

export function lineChoices(table: PresetTable, role: LineRole) {
  return table.columns.filter(column => {
    const type = column.field_type.toLowerCase();
    switch (role) {
      case LineRole.UnitPrice: case LineRole.Amount: return type === "money" && column.currency === "EUR";
      case LineRole.Rate: return type === "numeric";
      case LineRole.Quantity: return ["numeric", "int", "bigint"].includes(type);
      case LineRole.Number: return ["text", "numeric", "int", "bigint"].includes(type);
      default: return type === "text";
    }
  });
}

export function parentLinks(table: PresetTable, tables: PresetTable[]) {
  return table.columns.filter(c => !c.linked_value && tables.some(t => t.name.toLowerCase() === c.link_target?.toLowerCase() && t !== table));
}

function buyerSources(parent: PresetTable, tables: PresetTable[]) {
  const source = (table: PresetTable, link_column = "") => ({
    link_column, columns: table.columns.filter(c => c.field_type.toLowerCase() === "text"),
  });
  const linked = parent.columns.flatMap(link => {
    if (!link.link_target || link.linked_value || link.link_mode === LinkMode.Copied) return [];
    const target = tables.find(t => t.name.toLowerCase() === link.link_target?.toLowerCase());
    return target ? [source(target, link.name)] : [];
  });
  return [source(parent), ...linked];
}

export function buyerChoices(parent: PresetTable, tables: PresetTable[]) {
  return buyerSources(parent, tables).flatMap(({ link_column, columns }) => columns.map(({ name: column }) => ({
    column, link_column, name: link_column ? `${link_column} → ${column}` : column,
  })));
}

export function categoryName(columns: PresetColumn[], label: string) {
  const key = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  const taken = new Set(columns.map(c => key(c.name)));
  let name = label;
  for (let n = 2; taken.has(key(name)); n++) name = `${label} ${n}`;
  return name;
}

function match(columns: PresetColumn[], names: readonly string[]) {
  const key = (name: string) => name.normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "");
  const keys = names.map(key);
  const matches = columns.filter(c => keys.includes(key(c.name)));
  return matches.length === 1 ? matches[0].name : "";
}

export function suggestRows(table: PresetTable, tables: PresetTable[], link?: string): PresetRows {
  const links = parentLinks(table, tables);
  const selected = link === undefined && links.length === 1 ? links[0] : links.find(c => c.name === link);
  const parent = tables.find(t => t.name.toLowerCase() === selected?.link_target?.toLowerCase());
  const [own, ...linked] = parent ? buyerSources(parent, tables) : [];
  const matches = linked.map(({ link_column, columns }) => ({
    link_column, fields: buyerFields.map(({ names }) => match(columns, names)),
  }));
  const score = (source: typeof matches[number]) => source.fields.filter(Boolean).length;
  const best = matches.sort((a, b) => score(b) - score(a))[0];
  return {
    lines_table: table.name, parent_link: selected?.name ?? "",
    lines: lineFields.map(({ role, names }) => ({ role, column: match(lineChoices(table, role), names) })),
    buyer: buyerFields.map(({ role, names }, index) => {
      const column = match(own?.columns ?? [], names);
      if (column || !best?.fields[index]) return { role, column, link_column: "" };
      return { role, column: best.fields[index], link_column: best.link_column };
    }),
  };
}

export function missingFields(rows?: PresetRows): string[] {
  if (!rows) return ["einvoicing-preset-table"];
  const missing = rows.parent_link ? [] : ["einvoicing-preset-link"];
  for (const { role, label } of lineFields) {
    if (!(role in emptyLine) && !rows.lines.some(c => c.role === role && c.column)) missing.push(label);
  }
  return missing;
}

export function selectedRows(rows: PresetRows): PresetRows | undefined {
  if (missingFields(rows).length) return;
  return { ...rows, lines: rows.lines.filter(f => f.column), buyer: rows.buyer.filter(f => f.column) };
}
