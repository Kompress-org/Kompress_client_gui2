import { adjustment, collections, fieldSpec, groups, pathFor, paths, terms, type Section } from "./standard/invoice.ts";
import { codeLists, syntax } from "./standard/peppol.ts";

// Extend the server's Slovak preset and bind the same invoice rows to XML
// and the chosen document renderer in a single profile blueprint import.
export const mappingTable = "einvoice_sources";
export const invoiceTable = "einvoices";
export const presetName = "sk-efaktura-peppol-bis3";

type Column = { name: string; field_type: string; unique?: boolean; required?: boolean };
type Table = { name: string; columns: Column[]; root_table?: string; lifecycle_policy?: { owner_link_column: string }; row_display_columns?: string[] };
type Node = { path: string; column?: string; repeat_table?: string; via_column?: string; value?: string };
type Rule = { path: string; required: boolean; allowed_values?: string[]; severity: string; message?: string };
type Blueprint = {
  modules: string[];
  tables: Table[];
  profile: { einvoicing: { channels: { disabled?: boolean }[]; formats: { rules: Rule[] }[] }; xml_mappings: { table: string; nodes: Node[] }[] } & Record<string, unknown>;
};

const totals = ["Line total", "Allowances", "Charges", "Tax exclusive total", "Tax total", "Tax inclusive total", "Payable amount"];
const sections = [
  { title: "Faktúra", columns: [...groups.header, "Type code", "VAT currency"] },
  { title: "Dodávateľ", link: "Seller", columns: groups.seller },
  { title: "Odberateľ", link: "Buyer", columns: groups.buyer },
  { title: "Predchádzajúce faktúry", collection: "references", columns: groups.references },
  { title: "Platobné pokyny", collection: "payments", columns: groups.payments },
  { title: "Položky", collection: "lines", columns: ["Line ID", ...groups.lines, "Line amount"] },
  { title: "Zľavy a poplatky", collection: "adjustments", columns: adjustment },
  { title: "Rozpis DPH", collection: "vat", columns: ["VAT category", "VAT rate", "Taxable amount", "Tax amount"] },
  { title: "Celkom", columns: totals },
];
const labels: Record<string, string> = {
  Number: "Číslo faktúry", "Issue date": "Dátum vystavenia", "Due date": "Dátum splatnosti",
  "Tax point date": "Dátum vzniku daňovej povinnosti", "Payment terms": "Platobné podmienky",
  "VAT currency": "Mena DPH", "VAT total in EUR": "DPH v EUR", "Mandate reference": "Referencia mandátu",
  "Paid amount": "Uhradené", Rounding: "Zaokrúhlenie", "Legal information": "Právna forma a zápis v registri",
  Description: "Opis", "Seller item ID": "Kód položky dodávateľa",
  "Delivery date": "Dátum dodania", "Currency code": "Mena", "Buyer reference": "Referencia kupujúceho",
  "Order reference": "Objednávka", Note: "Poznámka", "Payment means": "Spôsob úhrady", IBAN: "IBAN",
  "Payment provider ID": "Identifikátor banky", "Payment ID": "Referencia platby", "Type code": "Typ",
  "Original invoice number": "Pôvodná faktúra", "Original issue date": "Dátum pôvodnej faktúry",
  Name: "Názov", "Registration ID": "IČO", "Tax ID": "DIČ", "VAT ID": "IČ DPH", Street: "Ulica",
  City: "Mesto", "Postal code": "PSČ", Country: "Štát",
  "Line ID": "Riadok", Item: "Názov", Quantity: "Množstvo",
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
  const lines = blueprint.tables.find(t => t.name === "einvoice_lines")!;
  root.columns.find(c => c.name === "Number")!.unique = true;
  root.row_display_columns = ["Number"];
  parties.row_display_columns = ["Name"];
  parties.columns.push({ name: "Snapshot key", field_type: "text", unique: true });
  for (const table of [root, lines]) {
    table.columns.push({ name: "Source table", field_type: "text" }, { name: "Source record", field_type: "text" });
  }
  blueprint.tables.push({ name: mappingTable, columns: [
    { name: "Source", field_type: "text", required: true, unique: true },
    { name: "Mapping", field_type: "text", required: true },
  ], row_display_columns: ["Source"] });
  // The domestic profile routes on DIČ. Keep one editable identity per
  // party and use separate schemes for IČO and electronic routing.
  parties.columns = parties.columns.filter(c => !["Electronic address", "Electronic address scheme"].includes(c.name));
  parties.columns.push({ name: "Legal information", field_type: "text" });
  lines.columns.push({ name: "Description", field_type: "text" }, { name: "Seller item ID", field_type: "text" });
  root.columns.push({ name: "Payment terms", field_type: "text" }, { name: "Tax point date", field_type: "date" });
  root.columns.push({ name: "VAT currency", field_type: "text" }, { name: "VAT total in EUR", field_type: "numeric" });
  nodes.push({ path: pathFor("BT-6"), column: "VAT currency" });
  const monetary = ["Allowances", "Charges", "Paid amount", "Rounding"];
  root.columns.push(...monetary.map(name => ({ name, field_type: "numeric" })));
  const owner = { name: "Invoice", field_type: "link(einvoices)", required: true };
  for (const key of ["references", "payments"] as const) {
    const columns = root.columns.filter(c => groups[key].includes(c.name));
    if (key === "payments") columns.push({ name: "Mandate reference", field_type: "text" });
    root.columns = root.columns.filter(c => !columns.includes(c));
    blueprint.tables.push({ name: "einvoice_" + key, columns: [owner, ...columns] });
    nodes.push({ path: pathFor(collections[key]), column: owner.name, repeat_table: "einvoice_" + key });
  }
  blueprint.tables.push({ name: "einvoice_adjustments", columns: [
    owner, ...adjustment.map(name => ({ name, field_type: ["Amount", "VAT rate"].includes(name) ? "numeric" : "text" })),
  ] });
  for (const key of Object.keys(collections)) {
    const table = blueprint.tables.find(t => t.name === "einvoice_" + key)!;
    table.root_table = invoiceTable;
    table.lifecycle_policy = { owner_link_column: owner.name };
    table.columns.find(c => c.name === owner.name)!.required = true;
  }

  for (const node of nodes) {
    if (node.column === "Electronic address") node.column = "Tax ID";
    if (node.column === "Electronic address scheme") {
      delete node.column;
      delete node.via_column;
      node.value = "0245";
    }
    // Never invent a payment, quantity unit or currency on export.
    if (node.column && ["Payment means", "Unit", "Currency code"].includes(node.column)) delete node.value;
  }
  for (const id of ["BT-30", "BT-47"]) nodes.push({ path: pathFor(id) + "/@schemeID", value: "0158" });
  const path = pathFor(collections.adjustments);
  nodes.push({ path, column: owner.name, repeat_table: "einvoice_adjustments" },
    { path: path + "/cbc:Amount/@currencyID", column: "Currency code", via_column: owner.name },
    { path: path + "/cac:TaxCategory/cac:TaxScheme/cbc:ID", value: "VAT" });
  for (const [index, id] of ["BT-107", "BT-108", "BT-113", "BT-114"].entries()) {
    const path = pathFor(id);
    nodes.push({ path, column: monetary[index] }, { path: path + "/@currencyID", column: "Currency code" });
  }

  const rules = blueprint.profile.einvoicing.formats[0].rules;
  function enforce(path: string, required: boolean, allowed_values?: string[], message?: string) {
    const rule = rules.find(r => r.path === path && !!r.allowed_values === !!allowed_values);
    if (rule) Object.assign(rule, { required: rule.required || required, allowed_values, severity: "error", message });
    else rules.push({ path, required, allowed_values, severity: "error", message });
  }
  // These values are generated by the draft calculator. Required line
  // and VAT values apply to each child row, independently of its parent.
  for (const [table, ids] of [
    [root, ["BG-4", "BG-7", "BT-3", "BT-106", "BT-109", "BT-110", "BT-112", "BT-115"]],
    [lines, ["BT-126", "BT-131"]],
    [blueprint.tables.find(t => t.name === "einvoice_vat")!, ["BT-116", "BT-117", "BT-118", "BT-119"]],
  ] as const) {
    for (const id of ids) {
      const field = id === "BG-4" ? "Seller" : id === "BG-7" ? "Buyer" : nodes.find(n => n.path === pathFor(id))!.column;
      table.columns.find(c => c.name === field)!.required = true;
    }
  }
  for (const section of Object.keys(terms) as Section[]) {
    const linked = section === "seller" || section === "buyer";
    const table = linked ? parties : section === "header" ? root : blueprint.tables.find(t => t.name === "einvoice_" + section)!;
    const via_column = linked ? (section === "seller" ? "Seller" : "Buyer") : undefined;
    for (const column of Object.keys(terms[section])) {
      const { path, required, codes } = fieldSpec(section, column);
      const node = nodes.find(n => n.path === path);
      if (!node) nodes.push({ path, column, via_column });
      else if (node.column !== column || node.via_column !== via_column) throw new Error("Unexpected Peppol binding " + path);
      // The parties share a physical table. Seller-only requirements
      // belong on the seller path, never on every buyer record.
      if (required && (!linked || (column in terms.buyer && column in terms.seller
        && fieldSpec("buyer", column).required && fieldSpec("seller", column).required))) {
        table.columns.find(c => c.name === column)!.required = true;
      }
      if (required) enforce(path, true);
      if (codes && codeLists[codes]) enforce(path, false, [...codeLists[codes]], "Invalid " + codes + " code");
    }
  }
  const secondTax = fieldSpec("header", "VAT total in EUR").path;
  nodes.push({ path: secondTax + "/@currencyID", column: "VAT currency" });
  // A format rule is evaluated once per matching parent. This enforces
  // required children without forcing their optional group into existence.
  for (const path of paths) {
    if (syntax[path][0].startsWith("1") && nodes.some(n => n.path === path || n.path.startsWith(path + "/"))) {
      enforce(path, true);
    }
  }
  enforce(pathFor("BT-31").split("/cbc:CompanyID")[0], true);
  enforce(pathFor("BT-119"), true);
  enforce(pathFor("BT-3"), true, ["380"]);
  for (const id of ["BT-40", "BT-55"]) enforce(pathFor(id), true, ["SK"]);
  for (const id of ["BT-95", "BT-118", "BT-151"]) enforce(pathFor(id), true, ["S", "Z"]);
  enforce(pathFor("BT-6"), false, ["EUR"]);
  const order = [...paths];
  order.splice(order.indexOf(pathFor("BG-22")), 0, secondTax, secondTax + "/@currencyID");
  for (const node of nodes) {
    if (!order.includes(node.path)) throw new Error("Unknown Peppol path " + node.path);
    if (!node.column && node.value) enforce(node.path, false, [node.value]);
  }
  for (const rule of rules) {
    if (rule.path.startsWith("cac:TaxTotal/cac:TaxSubtotal")) rule.path = rule.path.replace("cac:TaxTotal/", "cac:TaxTotal[1]/");
  }
  nodes.sort((a, b) => order.indexOf(a.path) - order.indexOf(b.path));
  const module = "documents_" + layout.kind;
  blueprint.modules.push(module);
  blueprint.profile[module] = await documents(layout);
  return JSON.stringify(blueprint);
}
