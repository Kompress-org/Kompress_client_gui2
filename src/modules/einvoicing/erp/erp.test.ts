import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { adjustmentMoney, blankMapping, calculate, orderMapping, parseMapping, populate, type Columns, type Invoice, type Source } from "./draft.ts";
import { erpBlueprint, invoiceBlueprint, invoiceTable } from "./setup.ts";
import { canImportInvoice } from "./permissions.ts";
import { fieldSpec, groupCaption, pathFor, paths, slovak } from "./standard/invoice.ts";
import { syntax } from "./standard/peppol.ts";
import { slovakRows } from "./standard/slovak.ts";

const seller = {
  Name: "A", Country: "SK", "Tax ID": "1234567890", "VAT ID": "SK1234567890",
  Street: "Hlavná 1", City: "Košice", "Postal code": "04001",
};
const line = { Item: "Stolička", Quantity: "2", Unit: "H87", "Unit price": "10", "VAT category": "S", "VAT rate": "23.00" };
function example(): Invoice {
  return {
    seller: { ...seller }, buyer: { ...seller, Name: "B", "Tax ID": "9876543210", "VAT ID": "" },
    references: [], payments: [], adjustments: [], lines: [{ ...line }],
    header: { Number: "VF1", "Buyer reference": "ABC", "Issue date": "2026-12-01", "Due date": "2026-12-15", "Currency code": "EUR" },
  };
}

test("the preset chairs example yields the expected totals and leaves the order untouched", () => {
  const draft = example();
  const result = calculate(draft);
  assert.equal(result.totals["Payable amount"], 2460n);
  assert.deepEqual(result.payments, []);
  assert.equal(result.header["Type code"], "380");
  assert.equal(result.totals["Line total"], 2000n);
  assert.deepEqual(result.vat, [{ category: "S", rate: "23", base: 2000n, cents: 460n }]);
  assert.equal(draft.lines[0]["Line amount"], undefined);
});

test("multiply before rounding, group VAT by rate, and apply discounts and charges exactly once", () => {
  const draft = example();
  draft.lines.push({ ...line, "VAT rate": "23", Quantity: "3", "Unit price": "0.335" },
    { ...line, "VAT rate": "5" }, { ...line, "VAT category": "Z", "VAT rate": "0" });
  draft.adjustments.push({ Charge: "false", Reason: "Discount", Amount: "1.01", "VAT category": "S", "VAT rate": "23" },
    { Charge: "true", Reason: "Delivery", Amount: "2", "VAT category": "S", "VAT rate": "5.0" });
  const result = calculate(draft);
  assert.equal(result.lines[1].cents, 101n);
  assert.equal(result.totals.Allowances, 101n);
  assert.equal(result.totals.Charges, 200n);
  assert.deepEqual(result.vat.map(v => v.base), [2000n, 2200n, 2000n]);
  assert.equal(result.totals["Payable amount"], 6770n);
});

test("reject missing references, invalid amounts and discounts exceeding their VAT group", () => {
  const draft = example();
  draft.header["Buyer reference"] = "";
  assert.throws(() => calculate(draft), /erp-reference/);
  draft.header["Order reference"] = "PO23";
  assert.equal(calculate(draft).header["Order reference"], "PO23");
  for (const price of ["", "1e2", "-2", "1,23"]) {
    assert.throws(() => calculate({ ...draft, lines: [{ ...line, "Unit price": price }] }));
  }
  draft.adjustments.push({ Charge: "false", Reason: "Discount", Amount: "21", "VAT category": "S", "VAT rate": "23" });
  assert.throws(() => calculate(draft), /erp-invalid/);
});

test("copy saved linked values, dotted aliases, code translations and exact record IDs", () => {
  const mapping = blankMapping();
  mapping.source = "Zakazka";
  mapping.detail = "Tovar";
  mapping.owner = "C.Zakazky";
  mapping.header.Number = { kind: "column", column: "C.Faktury" };
  mapping.buyer.Name = { kind: "column", link: "Odberatel", column: "Firma" };
  mapping.payments["Payment means"] = { kind: "constant", value: "10" };
  mapping.lines.Unit = { kind: "column", column: "MJ", translations: [["ks", "H87"]] };
  mapping.lines["Unit price"] = { kind: "column", column: "JPC" };
  const id = "9223372036854775807";
  const order: Source = { data: { id, "C.Faktury": "VF2" },
    resolved_links: { Odberatel: { status: 1, saved: { data: { Firma: "ABC" } } } } };
  const child = { data: { id: "5", "C.Zakazky": id, JPC: "12.30", MJ: "ks" } };
  const columns: Columns = { direct: [{ name: "C.Faktury", cell_kind: 1 }, { name: "MJ", cell_kind: 1 },
    { name: "JPC", cell_kind: 5, currency: "EUR" }], linked: { Odberatel: [{ name: "Firma", cell_kind: 1 }] } };
  const read = () => populate(parseMapping(JSON.stringify(mapping)), order, [child], columns, columns);
  const draft = read();
  assert.equal(draft.header.Number, "VF2");
  assert.equal(draft.payments[0]["Payment means"], "10");
  assert.deepEqual(draft.references, []);
  assert.equal(draft.buyer.Name, "ABC");
  assert.equal(draft.lines[0].Unit, "H87");
  assert.equal(draft.header["Source record"], id);
  assert.throws(() => populate(mapping, order, [child, child], columns, columns), /erp-stale/);
  child.data.MJ = "kg";
  assert.throws(read, /erp-untranslated/);
  child.data.MJ = "ks";
  columns.direct[2].currency = "USD";
  assert.throws(read, /erp-currency/);
  columns.direct[2].currency = "EUR";
  order.resolved_links!.Odberatel.status = 4;
  assert.throws(read, /erp-unreadable/);
});

test("order defaults use the actual buyer name and never infer supply or issue dates from the order", () => {
  const mapping = orderMapping();
  assert.deepEqual(mapping.buyer.Name, { kind: "column", link: "Odberatel", column: "Nazov" });
  assert.equal(mapping.header["Issue date"], undefined);
  assert.equal(mapping.header["Delivery date"], undefined);
  const draft = example();
  assert.deepEqual(mapping.buyer["Tax ID"], { kind: "column", link: "Odberatel", column: "DIC" });
  assert.equal(mapping.buyer["Electronic address"], undefined);
  draft.payments.push({ "Payment means": "30" });
  assert.throws(() => calculate(draft), /erp-missing/);
});

test("the Slovak workbook is distinct from the UBL syntax and preserves ambiguous source rows", () => {
  assert.equal(slovakRows.length, 226);
  assert.equal(paths.length, 277);
  assert.equal(slovak("BT-5").count, null);
  assert.equal(fieldSpec("header", "Currency code").count, "1..1");
  assert.throws(() => slovak("BT-125"), /ambiguous/);
  assert.equal(slovak("BT-25").count, "0");
  assert.equal(fieldSpec("references", "Original invoice number").required, true);
  assert.equal(fieldSpec("header", "Payment terms").required, false);
  assert.equal(fieldSpec("header", "Order reference").required, false);
  assert.equal(fieldSpec("payments", "Payment means").required, true);
  assert.equal(fieldSpec("payments", "IBAN").required, false);
  assert.equal(fieldSpec("buyer", "VAT ID").required, false);
  assert.equal(fieldSpec("seller", "VAT ID").required, false);
  assert.equal(fieldSpec("buyer", "Street").count, "0..1");
  assert.equal(fieldSpec("buyer", "Street").sk?.obligation, "required");
  assert.equal(fieldSpec("buyer", "Street").required, true);
  assert.equal(groupCaption("payments"), "BG-16 0..n");
  assert.equal(groupCaption("vat"), "BG-23 1..n");
  assert.equal(groupCaption("lines"), "BG-25 1..n");
  assert.equal(syntax["cac:TaxTotal"][0], "1..2");
});

test("Slovak party addresses, routing, VAT identity and date of supply are checked independently", () => {
  for (const role of ["seller", "buyer"] as const) {
    for (const field of ["Name", "Street", "City", "Postal code", "Tax ID", "Country"]) {
      const draft = example();
      draft[role][field] = "";
      assert.throws(() => calculate(draft), /erp-missing/);
    }
    for (const [field, value] of [["Tax ID", "0245:1234567890"], ["VAT ID", "1234567890"], ["Registration ID", "SK123"]]) {
      const draft = example();
      draft[role][field] = value;
      assert.throws(() => calculate(draft), /erp-invalid/);
    }
  }
  const draft = example();
  draft.seller["VAT ID"] = "";
  assert.throws(() => calculate(draft), /erp-missing/);
  draft.seller["VAT ID"] = "SK1122334455";
  draft.header["Delivery date"] = "2026-11-30";
  assert.throws(() => calculate(draft), /erp-tax-date/);
  draft.header["Tax point date"] = "2026-11-29";
  assert.equal(calculate(draft).header["Tax point date"], "2026-11-29");
  draft.header["Tax point date"] = draft.header["Issue date"];
  const confirmed = calculate(draft).header;
  assert.equal(confirmed["Tax point date"], draft.header["Issue date"]);
  assert.deepEqual(calculate({ ...draft, header: confirmed }).header, confirmed);
});

test("BR-CO-16 and BR-CO-25 apply to the balance after payments and rounding", () => {
  const draft = example();
  delete draft.header["Due date"];
  assert.throws(() => calculate(draft), /erp-due/);
  draft.header["Payment terms"] = "Pay within 30 days";
  draft.header["Paid amount"] = "4.50";
  draft.header.Rounding = "-0.01";
  assert.equal(calculate(draft).totals["Payable amount"], 2009n);
  delete draft.header["Payment terms"];
  draft.header["Paid amount"] = "24.59";
  assert.equal(calculate(draft).totals["Payable amount"], 0n);
  draft.header.Rounding = "-0.001";
  assert.throws(() => calculate(draft), /erp-invalid/);
});

test("optional collections require complete entries and BR-61 applies to each transfer", () => {
  const draft = example();
  draft.references.push({ "Original invoice number": "VF0" }, { "Original issue date": "2026-09-10" });
  assert.throws(() => calculate(draft), /erp-missing/);
  draft.references[1]["Original invoice number"] = "VF2";
  draft.payments.push({ "Payment means": "10" }, { "Payment means": "58" });
  assert.throws(() => calculate(draft), /erp-missing/);
  draft.payments[1].IBAN = "SK3112000000198742637541";
  assert.equal(calculate(draft).payments.length, 2);
  assert.equal(calculate(draft).references.length, 2);
  draft.payments[1] = { "Payment means": "59" };
  assert.throws(() => calculate(draft), /erp-missing/);
  draft.payments[1]["Mandate reference"] = "MDT1";
  assert.equal(calculate(draft).payments.length, 2);
  draft.payments[1]["Payment means"] = "999999";
  assert.throws(() => calculate(draft), /erp-invalid/);
});

test("use the published code lists and keep VAT in the accounting currency separate", () => {
  const draft = example();
  draft.lines[0].Unit = "XBX";
  assert.equal(calculate(draft).lines[0].row.Unit, "XBX");
  draft.lines[0].Unit = "ks";
  assert.throws(() => calculate(draft), /erp-invalid/);
  draft.lines[0].Unit = "H87";
  draft.header["Currency code"] = "QQQ";
  assert.throws(() => calculate(draft), /erp-invalid/);
  draft.header["Currency code"] = "USD";
  assert.throws(() => calculate(draft), /erp-eur/);
  draft.header["VAT total in EUR"] = "4.20";
  assert.equal(calculate(draft).euroVat, 420n);
  assert.equal(calculate(draft).header["VAT currency"], "EUR");
  assert.equal(calculate(draft).totals["Tax total"], 460n);
  draft.header["Currency code"] = "EUR";
  assert.throws(() => calculate(draft), /erp-eur/);
  delete draft.header["VAT total in EUR"];
  draft.buyer.Country = "CZ";
  assert.throws(() => calculate(draft), /erp-domestic/);
  draft.buyer.Country = "ZZ";
  assert.throws(() => calculate(draft), /erp-invalid/);
});

for (const layout of [{ kind: "text" }, { kind: "typst", version: "0.14.0" }] as const) {
  test(layout.kind + " binds every XML source of the actual Slovak preset exactly once", async () => {
    const file = process.env.KOMPRESS_SK_PRESET ?? new URL("../../../../../server/src/modules/einvoicing/presets/sk_efaktura_peppol_bis3.json", import.meta.url);
    const original = readFileSync(file, "utf8");
    const blueprint = JSON.parse(await erpBlueprint(original, layout));
    const stock = JSON.parse(original).profile.einvoicing.formats[0];
    const domestic = blueprint.profile.einvoicing.formats[0];
    assert.notEqual(domestic.name, stock.name);
    assert.equal(blueprint.profile.einvoicing.channels[0].format, domestic.name);
    assert.deepEqual(JSON.parse(await invoiceBlueprint(original, { kind: "text" })).profile.einvoicing.formats[0], domestic);
    assert.equal(new Set(domestic.rules.map((r: { path: string }) => r.path)).size, domestic.rules.length);
    for (const rule of stock.rules.filter((r: { message?: string }) => r.message)) {
      assert.equal(domestic.rules.find((r: { path: string }) => r.path === rule.path)?.message, rule.message);
    }
    assert.equal(blueprint.profile.einvoicing.channels[0].disabled, true);
    const xml = blueprint.profile.xml_mappings[0];
    assert.equal(xml.root, "Invoice");
    assert.deepEqual(xml.namespaces, [
      { prefix: "", uri: "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" },
      { prefix: "cac", uri: "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" },
      { prefix: "cbc", uri: "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" },
    ]);
    const nodes = new Map<string, { column?: string; value?: string; repeat_table?: string }>(
      xml.nodes.map((n: { path: string }) => [n.path, n]));
    assert.equal(nodes.size, xml.nodes.length);
    const expectedOrder = paths.filter(p => nodes.has(p));
    const second = "cac:TaxTotal[2]/cbc:TaxAmount";
    const registration = pathFor("BT-32").replace("PartyTaxScheme/", "PartyTaxScheme[2]/");
    expectedOrder.splice(expectedOrder.indexOf(pathFor("BT-27")), 0, registration, registration.replace("cbc:CompanyID", "cac:TaxScheme/cbc:ID"));
    expectedOrder.splice(expectedOrder.indexOf(pathFor("BT-106")), 0, second, second + "/@currencyID");
    assert.deepEqual([...nodes.keys()], expectedOrder);
    assert.equal(nodes.get(second)?.column, "VAT total in EUR");
    assert.equal(nodes.get("cbc:CustomizationID")?.value, "urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0");
    assert.equal(nodes.get("cbc:ProfileID")?.value, "urn:fdc:peppol.eu:2017:poacc:billing:01:1.0");
    for (const id of ["BT-34", "BT-49"]) {
      assert.equal(nodes.get(pathFor(id))?.column, "Tax ID");
      assert.deepEqual(nodes.get(pathFor(id) + "/@schemeID"), { path: pathFor(id) + "/@schemeID", value: "0245" });
    }
    for (const id of ["BT-30", "BT-47"]) assert.equal(nodes.get(pathFor(id) + "/@schemeID")?.value, "0158");
    for (const [path, node] of nodes) {
      if (path.endsWith("cac:TaxScheme/cbc:ID")) assert.equal(node.value, path.includes("PartyTaxScheme[2]") ? "TAX" : "VAT");
      if (path.endsWith("@currencyID")) assert.equal(node.column, path.startsWith(second) ? "VAT currency" : "Currency code");
    }
    // Every required child of every included element must have a source.
    const mapped = (path: string) => !path || nodes.has(path) || [...nodes.keys()].some(p => p.startsWith(path + "/"));
    for (const path of paths) {
      const parent = path.split("/").slice(0, -1).join("/");
      if (syntax[path][0].startsWith("1") && mapped(parent)) assert.ok(mapped(path), path);
    }
    assert.equal(nodes.get(pathFor("BT-81"))?.value, undefined);
    assert.equal(nodes.get(pathFor("BT-130"))?.value, undefined);
    assert.equal(nodes.get(pathFor("BG-16"))?.repeat_table, "einvoice_payments");
    assert.equal(nodes.get(pathFor("BG-3"))?.repeat_table, "einvoice_references");
    const findTable = (name: string) => blueprint.tables.find((t: { name: string }) => t.name === name);
    const column = (name: string, field: string) => findTable(name).columns.find((c: { name: string }) => c.name === field);
    assert.equal(column("einvoice_parties", "Street").required, true);
    assert.ok(!column("einvoice_parties", "VAT ID").required);
    assert.equal(column("einvoices", "Payment means"), undefined);
    assert.equal(column("einvoice_payments", "Payment means").required, true);
    assert.ok(!column("einvoice_payments", "IBAN").required);
    const rules = blueprint.profile.einvoicing.formats[0].rules;
    const required = (id: string) => rules.some((r: { path: string; required: boolean }) => r.path === pathFor(id) && r.required);
    for (const id of ["BT-35", "BT-37", "BT-38", "BT-50", "BT-52", "BT-53", "BT-31"]) assert.ok(required(id), id);
    for (const id of ["BT-9", "BG-16", "BG-17", "BG-3"]) assert.ok(!required(id), id);
    for (const id of ["BT-20", "BT-81", "BT-84", "BT-25"]) assert.ok(required(id), id);
    const docs = blueprint.profile["documents_" + layout.kind];
    const [template] = docs.templates;
    assert.equal(template.source_sha256, createHash("sha256").update(template.source_code).digest("hex"));
    const templatePaths = new Set(docs.invoice_bindings.map((b: { field_path: string }) => b.field_path));
    assert.equal(templatePaths.size, docs.invoice_bindings.length);
    const repeats: { path: string; table: string }[] = [];
    for (const node of blueprint.profile.xml_mappings[0].nodes) {
      if (node.repeat_table) {
        repeats.unshift({ path: node.path + "/", table: node.repeat_table });
        const child = blueprint.tables.find((t: { name: string }) => t.name === node.repeat_table);
        assert.equal(child.lifecycle_policy.owner_link_column, node.column);
        assert.equal(child.root_table, invoiceTable);
      } else if (node.column) {
        const scope = node.via_column === "Invoice" ? invoiceTable : repeats.find(r => node.path.startsWith(r.path))?.table ?? invoiceTable;
        const link = node.via_column === "Invoice" ? undefined : node.via_column;
        const matches = docs.invoice_bindings.filter((b: { table: string; column: string; source_column: string | null }) =>
          b.table === scope && b.column === (link ?? node.column) && b.source_column === (link ? node.column : null));
        assert.equal(matches.length, 1, node.path);
      }
    }
    const source = template.source_code;
    if (layout.kind === "text") {
      assert.ok(source.includes("{{#adjustments}}Zľavy a poplatky na položke"));
      const scope: string[] = [];
      const fields = new Set<string>();
      for (const [, tag] of source.matchAll(/\{\{([^}]+)\}\}/g)) {
        if (tag.startsWith("#")) scope.push(tag.slice(1) + "[].");
        else if (tag.startsWith("/")) scope.pop();
        else fields.add(scope.join("") + tag);
      }
      assert.deepEqual(fields, templatePaths);
    } else {
      for (const path of templatePaths) assert.ok(source.includes(JSON.stringify(path)));
    }
  });
}

test("invoice review rejects noncanonical dates and decimal overflow before import", () => {
  for (const field of ["Issue date", "Delivery date", "Due date", "Tax point date", "Original issue date"]) {
    for (const value of ["15.12.2026", "2026-02-29", "2026-12-15T10:00:00", "2026-12-15T10:00:00Z"]) {
      const draft = example();
      if (field === "Original issue date") draft.references.push({ "Original invoice number": "ABC", [field]: value });
      else draft.header[field] = value;
      assert.throws(() => calculate(draft), /erp-invalid/);
    }
  }
  const draft = example();
  draft.lines[0]["Unit price"] = "79228162514264337593543950336";
  assert.throws(() => calculate(draft), /erp-invalid/);
  draft.lines[0]["Unit price"] = "12345678901234567890123456789.900001";
  assert.throws(() => calculate(draft), /erp-invalid/);
  assert.deepEqual(adjustmentMoney({ Amount: "1.5", "Base amount": "15" }), { amount: 150n, base: 1500n });
});

test("mapped currency and translations must be usable and unique after trimming", () => {
  const mapping = orderMapping();
  const read = () => parseMapping(JSON.stringify(mapping));
  delete mapping.header["Currency code"];
  assert.throws(read, /erp-invalid/);
  mapping.header["Currency code"] = { kind: "manual" };
  assert.throws(read, /erp-invalid/);
  mapping.header["Currency code"] = { kind: "constant", value: "" };
  assert.throws(read, /erp-invalid/);
  mapping.header["Currency code"] = { kind: "column", column: "Currency" };
  for (const rows of [[[" ", "EUR"]], [["eur", ""]], [["eur", "ZZZ"]], [["eur", "EUR"], [" eur ", "EUR"]]]) {
    mapping.header["Currency code"].translations = rows as [string, string][];
    assert.throws(read, /erp-invalid/);
  }
  mapping.header["Currency code"].translations = [[" eur ", " EUR "]];
  assert.deepEqual(read().header["Currency code"], { kind: "column", column: "Currency", translations: [["eur", "EUR"]] });
});

test("empty optional links and money are distinct from unavailable records and unlabelled amounts", () => {
  const mapping = { ...blankMapping(), source: "order", detail: "items", owner: "parent" };
  mapping.header.Note = { kind: "column", link: "contact", column: "memo" };
  mapping.header["Paid amount"] = { kind: "column", column: "paid" };
  const columns = { direct: [{ name: "contact", cell_kind: 1, link_target: "people" },
    { name: "paid", cell_kind: 5, currency_column: "currency" }], linked: { contact: [{ name: "memo", cell_kind: 1 }] } };
  const order: Source = { data: { id: "1", contact: "", paid: "", currency: "" } };
  const load = () => populate(mapping, order, [{ data: { id: "2", parent: "1" } }], columns, columns);
  assert.equal(load().header.Note, "");
  assert.equal(load().header["Paid amount"], "");
  order.data.paid = "0.00";
  assert.throws(load, /erp-currency/);
  order.data.currency = "EUR";
  order.data.contact = "17";
  assert.throws(load, /erp-unreadable/);
  order.resolved_links = { contact: { status: 4 } };
  assert.throws(load, /erp-unreadable/);
});

test("draft access follows the originating profile and the tables used by the draft", () => {
  const grants = ["einvoices", "einvoice_parties", "einvoice_lines", "einvoice_vat"]
    .map(table => ({ object: "data:A/" + table, action: "import" }));
  grants.push({ object: "data:A/*", action: "read" });
  const draft = example();
  assert.equal(canImportInvoice(grants, "A", draft), true);
  assert.equal(canImportInvoice(grants, "B", draft), false);
  assert.equal(canImportInvoice(grants.slice(1), "A"), false);
  draft.lineAdjustments = [[{ Amount: "1.50" }]];
  assert.equal(canImportInvoice(grants, "A", draft), false);
  grants.push({ object: "data:A/einvoice_line_adjustments", action: "import" });
  assert.equal(canImportInvoice(grants, "A", draft), true);
});
