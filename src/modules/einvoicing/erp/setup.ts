import { adjustment, collections, fieldSpec, groups, lineAdjustment, pathFor, paths, terms, type Section } from "./standard/invoice.ts";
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
  profile: { einvoicing: { channels: { format: string; disabled?: boolean }[]; formats: { name: string; rules: Rule[] }[] }; xml_mappings: { table: string; nodes: Node[] }[] } & Record<string, unknown>;
};

const totals = ["Line total", "Allowances", "Charges", "Tax exclusive total", "Tax total", "Tax inclusive total", "Payable amount"];
const sections = [
  { title: "Faktúra", columns: [...groups.header, "Type code", "VAT currency"] },
  { title: "Dodávateľ", link: "Seller", columns: [...groups.seller, "Tax registration"] },
  { title: "Odberateľ", link: "Buyer", columns: groups.buyer },
  { title: "Predchádzajúce faktúry", collection: "references", columns: groups.references },
  { title: "Platobné pokyny", collection: "payments", columns: groups.payments },
  { title: "Položky", collection: "lines", columns: ["Line ID", ...groups.lines, "Line amount"] },
  { title: "Zľavy a poplatky na položke", collection: "line_adjustments", columns: [...lineAdjustment, "Currency code"] },
  { title: "Zľavy a poplatky", collection: "adjustments", columns: adjustment },
  { title: "Rozpis DPH", collection: "vat", columns: ["VAT category", "VAT rate", "Taxable amount", "Tax amount", "Exemption reason code", "Exemption reason"] },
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
  "Base quantity": "Základné množstvo", "Gross price": "Cena pred zľavou", "Price discount": "Zľava z ceny",
  "Tax registration": "Daňová registrácia", "Base amount": "Základ", Percentage: "Percento", "Reason code": "Kód dôvodu",
  "Exemption reason": "Dôvod oslobodenia", "Exemption reason code": "Kód oslobodenia",
  "Line amount": "Spolu bez DPH", Charge: "Poplatok", Reason: "Dôvod", Amount: "Suma",
  "Taxable amount": "Základ dane", "Tax amount": "Daň", "Line total": "Súčet položiek",
  Allowances: "Zľavy", Charges: "Poplatky", "Tax exclusive total": "Bez DPH", "Tax total": "DPH",
  "Tax inclusive total": "S DPH", "Payable amount": "Na úhradu",
};

export type Layout = { kind: "text" } | { kind: "typst"; version: string };

async function documents(layout: Layout) {
  const name = layout.kind === "text" ? "eFaktúra SK Text" : "eFaktúra SK Typst " + layout.version;
  const bindings = sections.flatMap(({ link, collection, columns }) => columns.map(column => ({
    field_path: (collection === "line_adjustments" ? "lines[].adjustments[]." : link ? link.toLowerCase() + "." : collection ? collection + "[]." : "") + column.toLowerCase().replaceAll(" ", "_"),
    table: collection ? "einvoice_" + collection : invoiceTable,
    column: link ?? column, source_table: link ? "einvoice_parties" : null,
    source_column: link ? column : null, source_global: false,
  })));
  const typst = layout.kind === "typst";
  function block({ title, collection, columns, link }: typeof sections[number]): string {
    const fields = columns.map(column => {
      const field = column.toLowerCase().replaceAll(" ", "_");
      const path = link ? link.toLowerCase() + "." + field : field;
      if (!typst) return labels[column] + "  {{" + path + "}}";
      const from = collection ? "row" : link ? 'data.at("' + link.toLowerCase() + '")' : "data";
      return '    entry("' + labels[column] + '", ' + from + '.at("' + field + '"))';
    });
    const nested = collection === "lines" ? block(sections.find(s => s.collection === "line_adjustments")!) : "";
    if (!typst && collection === "line_adjustments") {
      return "{{#adjustments}}" + title + "   " + fields.join("   ") + "\n\n{{/adjustments}}";
    }
    if (!typst) return title + "\n\n" + (collection
      ? "{{#" + collection + "}}" + fields.join("   ") + "\n\n" + nested
        + "{{/" + collection + "}}"
      : fields.join("\n\n"));
    const heading = '  heading(level: 2, "' + title + '")\n';
    if (collection === "line_adjustments") return '    for row in row.at("adjustments") {\n' + fields.join("\n") + '\n    }\n';
    return collection ? '  if data.at("' + collection + '").len() > 0 {\n' + heading +
      '  for row in data.at("' + collection + '") {\n' + fields.join("\n") + '\n' + nested + '    parbreak()\n  }\n  }'
      : heading + fields.join("\n");
  }
  const blocks = sections.filter(s => s.collection !== "line_adjustments").map(block);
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

export async function invoiceBlueprint(json: string, layout: Layout) {
  const blueprint: Blueprint = JSON.parse(json);
  const { channels, formats } = blueprint.profile.einvoicing;
  const format = formats[0];
  const originalName = format.name;
  for (const channel of channels) channel.disabled = true;
  const root = blueprint.tables.find(t => t.name === invoiceTable)!;
  const parties = blueprint.tables.find(t => t.name === "einvoice_parties")!;
  const nodes = blueprint.profile.xml_mappings.find(m => m.table === invoiceTable)!.nodes;
  const lines = blueprint.tables.find(t => t.name === "einvoice_lines")!;
  root.columns.find(c => c.name === "Number")!.unique = true;
  root.row_display_columns = ["Number"];
  parties.row_display_columns = ["Name"];
  parties.columns.push({ name: "Snapshot key", field_type: "text", unique: true });
  // The domestic profile routes on DIČ. Keep one editable identity per
  // party and use separate schemes for IČO and electronic routing.
  parties.columns = parties.columns.filter(c => !["Electronic address", "Electronic address scheme"].includes(c.name));
  parties.columns.push({ name: "Legal information", field_type: "text" });
  parties.columns.push({ name: "Tax registration", field_type: "text" });
  lines.columns.push({ name: "Line key", field_type: "text", unique: true },
    ...["Base quantity", "Gross price", "Price discount"].map(name => ({ name, field_type: "numeric" })));
  const vat = blueprint.tables.find(t => t.name === "einvoice_vat")!;
  vat.columns.push({ name: "Exemption reason code", field_type: "text" }, { name: "Exemption reason", field_type: "text" });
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
  const adjustmentColumn = (name: string) => ({
    name, field_type: ["Amount", "VAT rate", "Base amount", "Percentage"].includes(name) ? "numeric" : "text",
  });
  blueprint.tables.push({ name: "einvoice_adjustments", columns: [owner, ...adjustment.map(adjustmentColumn)] });
  blueprint.tables.push({ name: "einvoice_line_adjustments", columns: [
    { name: "Line", field_type: "link(einvoice_lines)", required: true },
    { name: "Currency code", field_type: "text", required: true },
    ...lineAdjustment.map(adjustmentColumn),
  ] });
  for (const key of Object.keys(collections)) {
    const table = blueprint.tables.find(t => t.name === "einvoice_" + key)!;
    const link = key === "line_adjustments" ? "Line" : owner.name;
    table.root_table = invoiceTable;
    table.lifecycle_policy = { owner_link_column: link };
    table.columns.find(c => c.name === link)!.required = true;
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
  const taxRegistration = pathFor("BT-32").replace("cac:PartyTaxScheme/", "cac:PartyTaxScheme[2]/");
  const registrationScheme = taxRegistration.replace("cbc:CompanyID", "cac:TaxScheme/cbc:ID");
  nodes.push({ path: taxRegistration, via_column: "Seller", column: "Tax registration" },
    { path: registrationScheme, value: "TAX" },
    { path: pathFor("BT-120"), column: "Exemption reason" },
    { path: pathFor("BT-121"), column: "Exemption reason code" });
  const linePath = pathFor(collections.line_adjustments);
  nodes.push({ path: linePath, column: "Line", repeat_table: "einvoice_line_adjustments" },
    { path: pathFor("BT-147").replace("/cbc:Amount", "/cbc:ChargeIndicator"), value: "false" });
  for (const id of ["BT-136", "BT-137", "BT-147", "BT-148", "BT-93"]) {
    const amount = pathFor(id);
    nodes.push({ path: amount + "/@currencyID", column: "Currency code",
      via_column: amount.startsWith(linePath + "/") ? undefined : owner.name });
  }
  const path = pathFor(collections.adjustments);
  nodes.push({ path, column: owner.name, repeat_table: "einvoice_adjustments" },
    { path: path + "/cbc:Amount/@currencyID", column: "Currency code", via_column: owner.name },
    { path: path + "/cac:TaxCategory/cac:TaxScheme/cbc:ID", value: "VAT" });
  for (const [index, id] of ["BT-107", "BT-108", "BT-113", "BT-114"].entries()) {
    const path = pathFor(id);
    nodes.push({ path, column: monetary[index] }, { path: path + "/@currencyID", column: "Currency code" });
  }

  const byPath = new Map<string, Rule>();
  function enforce(path: string, required: boolean, allowed_values?: string[], message?: string) {
    const rule: Rule = byPath.get(path) ?? { path, required: false, severity: "error" };
    rule.required ||= required;
    if (allowed_values) rule.allowed_values = allowed_values;
    if (message) rule.message = message;
    byPath.set(path, rule);
  }
  for (const rule of format.rules) enforce(rule.path, rule.required, rule.allowed_values, rule.message);
  // These values are generated by the draft calculator. Required line
  // and VAT values apply to each child row, independently of its parent.
  for (const [table, ids] of [
    [root, ["BG-4", "BG-7", "BT-3", "BT-106", "BT-109", "BT-110", "BT-112", "BT-115"]],
    [lines, ["BT-126", "BT-131"]],
    [blueprint.tables.find(t => t.name === "einvoice_vat")!, ["BT-116", "BT-117", "BT-118"]],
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
  enforce(pathFor("BT-121"), false, [...codeLists.vatex], "Invalid VATEX code");
  enforce(pathFor("BT-3"), true, ["380"]);
  for (const id of ["BT-40", "BT-55"]) enforce(pathFor(id), true, ["SK"]);
  for (const id of ["BT-95", "BT-118", "BT-151"]) enforce(pathFor(id), true, ["S", "Z", "E", "AE", "O"]);
  enforce(pathFor("BT-6"), false, ["EUR"]);
  const order = [...paths];
  order.splice(order.indexOf(pathFor("BT-27")), 0, taxRegistration, registrationScheme);
  order.splice(order.indexOf(pathFor("BG-22")), 0, secondTax, secondTax + "/@currencyID");
  for (const node of nodes) {
    if (!order.includes(node.path)) throw new Error("Unknown Peppol path " + node.path);
    if (!node.column && node.value && node.path !== registrationScheme && !node.path.endsWith("cac:PartyTaxScheme/cac:TaxScheme/cbc:ID")) {
      enforce(node.path, false, [node.value]);
    }
  }
  enforce(pathFor("BT-31").replace("cbc:CompanyID", "cac:TaxScheme/cbc:ID"), false, ["VAT", "TAX"]);
  enforce(pathFor("BT-48").replace("cbc:CompanyID", "cac:TaxScheme/cbc:ID"), false, ["VAT"]);
  format.rules = [...byPath.values()];
  for (const rule of format.rules) {
    if (rule.path.startsWith("cac:TaxTotal/cac:TaxSubtotal")) rule.path = rule.path.replace("cac:TaxTotal/", "cac:TaxTotal[1]/");
  }
  // Formats are global. Reuse an identical definition across profiles and
  // keep both the stock preset and previous domestic revisions intact.
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(format)));
  const revision = Array.from(new Uint8Array(hash, 0, 6), b => b.toString(16).padStart(2, "0")).join("");
  format.name = "Peppol BIS Billing 3.0 (SK eFaktúra, domestic) " + revision;
  for (const channel of channels) if (channel.format === originalName) channel.format = format.name;
  nodes.sort((a, b) => order.indexOf(a.path) - order.indexOf(b.path));
  const module = "documents_" + layout.kind;
  blueprint.modules.push(module);
  blueprint.profile[module] = await documents(layout);
  return JSON.stringify(blueprint);
}

export async function erpBlueprint(json: string, layout: Layout) {
  const blueprint: Blueprint = JSON.parse(await invoiceBlueprint(json, layout));
  const root = blueprint.tables.find(t => t.name === invoiceTable)!;
  const lines = blueprint.tables.find(t => t.name === "einvoice_lines")!;
  for (const table of [root, lines]) {
    table.columns.push({ name: "Source table", field_type: "text" }, { name: "Source record", field_type: "text" });
  }
  blueprint.tables.push({ name: mappingTable, columns: [
    { name: "Source", field_type: "text", required: true, unique: true },
    { name: "Mapping", field_type: "text", required: true },
  ], row_display_columns: ["Source"] });
  return JSON.stringify(blueprint);
}
