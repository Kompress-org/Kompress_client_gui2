import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { blankMapping, orderMapping, validCurrency, validTranslations, type Invoice } from "./draft.ts";
import { invoiceBlueprint, invoiceTable } from "./setup.ts";
import { canCreateInvoice } from "./permissions.ts";
import * as wire from "./wire.ts";
import { fieldSpec, groupCaption, pathFor, paths, slovak } from "./standard/invoice.ts";
import { syntax } from "./standard/peppol.ts";
import { slovakRows } from "./standard/slovak.ts";

// Files of the Kompress repository, which a separate worktree can point to.
const kompress = (path: string) => process.env.KOMPRESS_ROOT
  ? process.env.KOMPRESS_ROOT + "/" + path : new URL("../../../../../" + path, import.meta.url);

test("fields, sections and kinds keep the numbers of the API", () => {
  const proto = readFileSync(kompress("common/proto/einvoicing.proto"), "utf8");
  const values = (name: string) => [...proto.match(new RegExp("enum " + name + " \\{([^}]*)\\}"))![1].matchAll(/^\s*([A-Z0-9_]+) = (\d+);/gm)]
    .map(match => [match[1], Number(match[2])] as const).filter(([, value]) => value);
  const key = (prefix: string, name: string) => prefix + name.replace(/([a-z])([A-Z])/g, "$1_$2").replaceAll(" ", "_").toUpperCase();
  assert.deepEqual(wire.fields.map((name, i) => [key("INVOICE_FIELD_", name), i + 1]), values("InvoiceField"));
  const enumeration = (prefix: string, all: Record<string, number>) => Object.entries(all).map(([name, value]) => [key(prefix, name), value]);
  assert.deepEqual(enumeration("INVOICE_ADJUSTMENT_KIND_", wire.AdjustmentKind), values("InvoiceAdjustmentKind"));
  assert.deepEqual(enumeration("INVOICE_PROBLEM_KIND_", wire.ProblemKind), values("InvoiceProblemKind"));
  const singular = Object.entries(wire.sections).map(([name, value]) => ["INVOICE_SECTION_" + name.replace(/s$/, "").toUpperCase(), value]);
  assert.deepEqual(singular, values("InvoiceSection"));
});

test("a mapping reaches the server without manual or blank fields and comes back unchanged", () => {
  const mapping = { ...blankMapping(), source: "Zakazka", detail: "Tovar", owner: "C.Zakazky" };
  mapping.header.Number = { kind: "manual" };
  mapping.header.Note = { kind: "constant", value: " " };
  mapping.buyer.Name = { kind: "column", link: "Odberatel", column: "Firma", translations: [] };
  mapping.lines.Unit = { kind: "column", column: "MJ", link: undefined, translations: [["ks", "H87"]] };
  const sent = wire.mappingToWire("A", mapping);
  assert.equal(sent.fields.some(entry => ["Number", "Note"].includes(wire.fieldName(entry.field))), false);
  assert.deepEqual(sent.fields.find(entry => wire.fieldName(entry.field) === "Unit"), {
    section: wire.sections.lines, field: 34,
    source: { Column: { column: "MJ", link_column: "", translations: [{ source_value: "ks", invoice_value: "H87" }] } },
  });
  delete mapping.header.Number;
  delete mapping.header.Note;
  assert.deepEqual(wire.mappingFromWire(sent), mapping);
});

test("a draft round-trips with amounts in their own currency and adjustments by kind", () => {
  const draft: Invoice = {
    header: { Number: "VF1", "Currency code": "USD", "Paid amount": "4.50", "VAT total in EUR": "4.20" },
    seller: { Name: "A" }, buyer: { Name: "B" }, references: [{ "Original invoice number": "VF0" }], payments: [{ "Payment means": "10" }],
    lines: [{ Item: "Stolička", "Unit price": "10" }, { Item: "Stôl" }], exemptionReason: "",
    lineAdjustments: [[{ Amount: "1.00", Charge: "false" }], []], adjustments: [{ Amount: "2", Reason: "Balné", Charge: "true" }],
  };
  const sent = wire.draftToWire(draft);
  const money = (row: wire.ValueWire[], field: string) => row.find(value => wire.fieldName(value.field) === field)!.value;
  assert.deepEqual(money(sent.header, "Paid amount"), { Money: { amount: "4.50", currency: "USD" } });
  assert.deepEqual(money(sent.header, "VAT total in EUR"), { Money: { amount: "4.20", currency: "EUR" } });
  assert.equal(sent.lines[0].adjustments[0].kind, wire.AdjustmentKind.Allowance);
  assert.equal(sent.adjustments[0].kind, wire.AdjustmentKind.Charge);
  assert.deepEqual(wire.draftFromWire(sent), draft);
  // What was typed is sent as typed, so the server can point at a slip.
  draft.lines[0]["Unit price"] = "1,23";
  assert.deepEqual(money(wire.draftToWire(draft).lines[0].values, "Unit price"), { Money: { amount: "1,23", currency: "USD" } });
});

test("order defaults use the actual buyer name and never infer supply or issue dates from the order", () => {
  const mapping = orderMapping();
  assert.deepEqual(mapping.buyer.Name, { kind: "column", link: "Odberatel", column: "Nazov" });
  assert.equal(mapping.header["Issue date"], undefined);
  assert.equal(mapping.header["Delivery date"], undefined);
  assert.deepEqual(mapping.buyer["Tax ID"], { kind: "column", link: "Odberatel", column: "DIC" });
  assert.equal(mapping.buyer["Electronic address"], undefined);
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

for (const layout of [{ kind: "text" }, { kind: "typst", version: "0.14.0" }] as const) {
  test(layout.kind + " binds every XML source of the actual Slovak preset exactly once", async () => {
    const file = process.env.KOMPRESS_SK_PRESET ?? new URL("../../../../../server/src/modules/einvoicing/presets/sk_efaktura_peppol_bis3.json", import.meta.url);
    const original = readFileSync(file, "utf8");
    const blueprint = JSON.parse(await invoiceBlueprint(original, layout));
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

test("a mapped currency and translations must be usable and unique after trimming", () => {
  for (const binding of [undefined, { kind: "manual" }, { kind: "constant", value: "" }, { kind: "constant", value: "QQQ" }] as const) {
    assert.equal(validCurrency(binding), false);
  }
  assert.ok(validCurrency({ kind: "constant", value: " EUR " }));
  assert.ok(validCurrency({ kind: "column", column: "Mena" }));
  for (const pairs of [[[" ", "EUR"]], [["eur", ""]], [["eur", "ZZZ"]], [["eur", "EUR"], [" eur ", "EUR"]]]) {
    assert.equal(validTranslations(pairs as [string, string][], "ISO4217"), false);
  }
  assert.ok(validTranslations([[" eur ", " EUR "]], "ISO4217"));
  assert.ok(validTranslations(undefined));
});

test("creating follows the originating profile and needs the invoice and party tables", () => {
  const grants = ["einvoices", "einvoice_parties"].map(table => ({ object: "data:A/" + table, action: "insert" }));
  assert.equal(canCreateInvoice(grants, "A"), true);
  assert.equal(canCreateInvoice(grants, "B"), false);
  assert.equal(canCreateInvoice(grants.slice(1), "A"), false);
});
