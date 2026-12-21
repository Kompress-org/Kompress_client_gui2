// The Slovak preset owns the UBL mapping. The desktop adds the document
// bindings to that same table family in one profile blueprint import.
export const mappingTable = "einvoice_sources";
export const invoiceTable = "einvoices";
export const presetName = "sk-efaktura-peppol-bis3";

type Column = { name: string; field_type: string; unique?: boolean; required?: boolean };
type Table = { name: string; columns: Column[]; root_table?: string; lifecycle_policy?: { owner_link_column: string }; row_display_columns?: string[] };
type Node = { path: string; column?: string; repeat_table?: string; via_column?: string; value?: string };
type Blueprint = {
  modules: string[];
  tables: Table[];
  profile: { einvoicing: { channels: { disabled?: boolean }[] }; xml_mappings: { table: string; nodes: Node[] }[] } & Record<string, unknown>;
};

export const party = ["Name", "Registration ID", "Tax ID", "VAT ID", "Street", "City", "Postal code", "Country", "Electronic address", "Electronic address scheme"];
export const header = ["Number", "Issue date", "Due date", "Delivery date", "Currency code", "Buyer reference", "Order reference", "Note", "Payment means", "IBAN", "Payment provider ID", "Payment ID"];
export const item = ["Item", "Quantity", "Unit", "Unit price", "VAT category", "VAT rate"];
export const adjustment = ["Charge", "Reason", "Amount", "VAT category", "VAT rate"];
const totals = ["Line total", "Allowances", "Charges", "Tax exclusive total", "Tax total", "Tax inclusive total", "Payable amount"];
const sections = [
  { title: "Faktúra", columns: [...header, "Type code", "Original invoice number", "Original issue date"] },
  { title: "Dodávateľ", link: "Seller", columns: party },
  { title: "Odberateľ", link: "Buyer", columns: party },
  { title: "Položky", collection: "lines", columns: ["Line ID", ...item, "Line amount"] },
  { title: "Zľavy a poplatky", collection: "adjustments", columns: adjustment },
  { title: "Rozpis DPH", collection: "vat", columns: ["VAT category", "VAT rate", "Taxable amount", "Tax amount"] },
  { title: "Celkom", columns: totals },
];
const labels: Record<string, string> = {
  Number: "Číslo faktúry", "Issue date": "Dátum vystavenia", "Due date": "Dátum splatnosti",
  "Delivery date": "Dátum dodania", "Currency code": "Mena", "Buyer reference": "Referencia kupujúceho",
  "Order reference": "Objednávka", Note: "Poznámka", "Payment means": "Spôsob úhrady", IBAN: "IBAN",
  "Payment provider ID": "Identifikátor banky", "Payment ID": "Referencia platby", "Type code": "Typ",
  "Original invoice number": "Pôvodná faktúra", "Original issue date": "Dátum pôvodnej faktúry",
  Name: "Názov", "Registration ID": "IČO", "Tax ID": "DIČ", "VAT ID": "IČ DPH", Street: "Ulica",
  City: "Mesto", "Postal code": "PSČ", Country: "Štát", "Electronic address": "Elektronická adresa",
  "Electronic address scheme": "Schéma adresy", "Line ID": "Riadok", Item: "Názov", Quantity: "Množstvo",
  Unit: "MJ", "Unit price": "Cena bez DPH", "VAT category": "Kategória DPH", "VAT rate": "DPH %",
  "Line amount": "Spolu bez DPH", Charge: "Poplatok", Reason: "Dôvod", Amount: "Suma",
  "Taxable amount": "Základ dane", "Tax amount": "Daň", "Line total": "Súčet položiek",
  Allowances: "Zľavy", Charges: "Poplatky", "Tax exclusive total": "Bez DPH", "Tax total": "DPH",
  "Tax inclusive total": "S DPH", "Payable amount": "Na úhradu",
};

export type Layout = { kind: "text" } | { kind: "typst"; version: string };

async function documents(layout: Layout) {
  const name = layout.kind === "text" ? "eFaktúra SK Text" : "eFaktúra SK Typst " + layout.version;
  const bindings = sections.flatMap(({ link, collection, columns }) => columns.map(column => ({
    field_path: (link ? link.toLowerCase() + "." : collection ? collection + "[]." : "") + column.toLowerCase().replaceAll(" ", "_"),
    table: collection ? "einvoice_" + collection : invoiceTable,
    column: link ?? column, source_table: link ? "einvoice_parties" : null,
    source_column: link ? column : null, source_global: false,
  })));
  const typst = layout.kind === "typst";
  const blocks = sections.map(({ title, collection, columns, link }) => {
    const fields = columns.map(column => {
      const field = column.toLowerCase().replaceAll(" ", "_");
      const path = link ? link.toLowerCase() + "." + field : field;
      if (!typst) return labels[column] + "  {{" + path + "}}";
      const from = collection ? "row" : link ? 'data.at("' + link.toLowerCase() + '")' : "data";
      return '    entry("' + labels[column] + '", ' + from + '.at("' + field + '"))';
    });
    if (!typst) return title + "\n\n" + (collection
      ? "{{#" + collection + "}}" + fields.join("   ") + "\n\n{{/" + collection + "}}"
      : fields.join("\n\n"));
    const heading = '  heading(level: 2, "' + title + '")\n';
    return collection ? '  if data.at("' + collection + '").len() > 0 {\n' + heading +
      '  for row in data.at("' + collection + '") {\n' + fields.join("\n") + '\n    parbreak()\n  }\n  }'
      : heading + fields.join("\n");
  });
  const source = typst ? `#let kompress_fields = (
  ${bindings.map(b => JSON.stringify(b.field_path)).join(",\n  ")},
)
#let kompress_render(data) = {
  set page(paper: "a4", margin: 16mm)
  set text(size: 10pt, lang: "sk")
  let entry(label, value) = {
    if value != none and value != "" { [#label #strong(str(value)) #h(5pt)] }
  }
${blocks.join("\n")}
}
` : blocks.join("\n\n\n");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source));
  const sha = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
  const ref = { template_name: name, template_source_sha256: sha };
  return {
    templates: [{ name, input_table_name: invoiceTable, source_code: source, source_sha256: sha,
      renderer_version: layout.kind === "text" ? "plain-text-v1" : layout.version }],
    enabled_templates: [{ ...ref, root_table: invoiceTable, input_table_name: invoiceTable }],
    invoice_bindings: bindings.map((binding, ordinal) => ({ ...ref, ordinal, ...binding })),
  };
}

export async function erpBlueprint(json: string, layout: Layout) {
  const blueprint: Blueprint = JSON.parse(json);
  for (const channel of blueprint.profile.einvoicing.channels) channel.disabled = true;
  const root = blueprint.tables.find(t => t.name === invoiceTable)!;
  const parties = blueprint.tables.find(t => t.name === "einvoice_parties")!;
  const nodes = blueprint.profile.xml_mappings.find(m => m.table === invoiceTable)!.nodes;
  const number = root.columns.find(c => c.name === "Number")!;
  number.unique = true;
  number.required = true;
  root.row_display_columns = ["Number"];
  parties.row_display_columns = ["Name"];
  parties.columns.push({ name: "Snapshot key", field_type: "text", unique: true });
  for (const table of [root, blueprint.tables.find(t => t.name === "einvoice_lines")!]) {
    table.columns.push({ name: "Source table", field_type: "text" }, { name: "Source record", field_type: "text" });
  }
  blueprint.tables.push({ name: mappingTable, columns: [
    { name: "Source", field_type: "text", required: true, unique: true },
    { name: "Mapping", field_type: "text", required: true },
  ], row_display_columns: ["Source"] });
  blueprint.tables.push({ name: "einvoice_adjustments", columns: [
    { name: "Invoice", field_type: "link(einvoices)" },
    ...adjustment.map(name => ({ name, field_type: ["Amount", "VAT rate"].includes(name) ? "numeric" : "text" })),
  ] });
  for (const { collection } of sections) {
    if (!collection) continue;
    const table = blueprint.tables.find(t => t.name === "einvoice_" + collection)!;
    table.root_table = invoiceTable;
    table.lifecycle_policy = { owner_link_column: "Invoice" };
    table.columns.find(c => c.name === "Invoice")!.required = true;
  }
  const path = "cac:AllowanceCharge";
  const currency = { column: "Currency code", value: "EUR" };
  nodes.splice(nodes.findIndex(n => n.path.startsWith("cac:TaxTotal/")), 0,
    { path, column: "Invoice", repeat_table: "einvoice_adjustments" },
    { path: path + "/cbc:ChargeIndicator", column: "Charge" },
    { path: path + "/cbc:AllowanceChargeReason", column: "Reason" },
    { path: path + "/cbc:Amount", column: "Amount" },
    { path: path + "/cbc:Amount/@currencyID", ...currency, via_column: "Invoice" },
    { path: path + "/cac:TaxCategory/cbc:ID", column: "VAT category" },
    { path: path + "/cac:TaxCategory/cbc:Percent", column: "VAT rate" },
    { path: path + "/cac:TaxCategory/cac:TaxScheme/cbc:ID", value: "VAT" });
  const payable = nodes.findIndex(n => n.column === "Payable amount");
  const extra = ["Allowances", "Charges"];
  root.columns.push(...extra.map(name => ({ name, field_type: "numeric" })));
  nodes.splice(payable, 0, ...extra.flatMap((column, i) => {
    const path = "cac:LegalMonetaryTotal/cbc:" + (i ? "Charge" : "Allowance") + "TotalAmount";
    return [{ path, column }, { path: path + "/@currencyID", ...currency }];
  }));
  const module = "documents_" + layout.kind;
  blueprint.modules.push(module);
  blueprint.profile[module] = await documents(layout);
  return JSON.stringify(blueprint);
}
