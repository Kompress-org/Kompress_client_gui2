import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { blankMapping, calculate, orderMapping, parseMapping, populate, type Columns, type Invoice, type Source } from "./draft.ts";
import { erpBlueprint, invoiceTable } from "./setup.ts";

const seller = { Name: "A", Country: "SK", "Electronic address": "1234567890", "Electronic address scheme": "0245" };
const line = { Item: "Stolička", Quantity: "2", Unit: "H87", "Unit price": "10", "VAT category": "S", "VAT rate": "23.00" };
function example(): Invoice {
  return {
    seller, buyer: { ...seller, Name: "B" }, adjustments: [], lines: [{ ...line }],
    header: { Number: "VF1", "Payment means": "10", "Buyer reference": "ABC", "Issue date": "2026-12-01", "Due date": "2026-12-15", "Currency code": "EUR" },
  };
}

test("the preset chairs example yields the expected totals and leaves the order untouched", () => {
  const draft = example();
  const result = calculate(draft);
  assert.equal(result.totals["Payable amount"], 2460n);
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
  assert.deepEqual(result.vat.map(v => v.base), [2000n, 2200n, 2000n]);
  assert.equal(result.totals["Payable amount"], 6770n);
});

test("reject missing references, invalid amounts and discounts exceeding their VAT group", () => {
  const draft = example();
  draft.header["Buyer reference"] = "";
  assert.throws(() => calculate(draft), /erp-reference/);
  draft.header["Order reference"] = "PO23";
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
  mapping.lines.Unit = { kind: "column", column: "MJ", translations: [["ks", "H87"]] };
  mapping.lines["Unit price"] = { kind: "column", column: "JPC" };
  const id = "9223372036854775807";
  const order: Source = { data: { id, "C.Faktury": "VF2" },
    resolved_links: { Odberatel: { status: 1, saved: { data: { Firma: "ABC" } } } } };
  const child = { data: { id: "5", "C.Zakazky": id, JPC: "12.30", MJ: "ks" } };
  const columns: Columns = { direct: [{ name: "C.Faktury", cell_kind: 1 }, { name: "MJ", cell_kind: 1 },
    { name: "JPC", cell_kind: 6, currency: "EUR" }], linked: { Odberatel: [{ name: "Firma", cell_kind: 1 }] } };
  const read = () => populate(parseMapping(JSON.stringify(mapping)), order, [child], columns, columns);
  const draft = read();
  assert.equal(draft.header.Number, "VF2");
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
  draft.header["Payment means"] = "30";
  assert.throws(() => calculate(draft), /erp-missing/);
});

for (const layout of [{ kind: "text" }, { kind: "typst", version: "0.14.0" }] as const) {
  test(layout.kind + " binds every XML source of the actual Slovak preset exactly once", async () => {
    const file = process.env.KOMPRESS_SK_PRESET ?? new URL("../../../../../server/src/modules/einvoicing/presets/sk_efaktura_peppol_bis3.json", import.meta.url);
    const blueprint = JSON.parse(await erpBlueprint(readFileSync(file, "utf8"), layout));
    assert.equal(blueprint.profile.einvoicing.channels[0].disabled, true);
    const docs = blueprint.profile["documents_" + layout.kind];
    const [template] = docs.templates;
    assert.equal(template.source_sha256, createHash("sha256").update(template.source_code).digest("hex"));
    const paths = new Set(docs.invoice_bindings.map((b: { field_path: string }) => b.field_path));
    assert.equal(paths.size, docs.invoice_bindings.length);
    let prefix = "", table = invoiceTable;
    for (const node of blueprint.profile.xml_mappings[0].nodes) {
      if (node.repeat_table) {
        prefix = node.path + "/";
        table = node.repeat_table;
        const child = blueprint.tables.find((t: { name: string }) => t.name === table);
        assert.equal(child.lifecycle_policy.owner_link_column, node.column);
        assert.equal(child.root_table, invoiceTable);
      } else if (node.column) {
        const scope = node.path.startsWith(prefix) && node.via_column !== "Invoice" ? table : invoiceTable;
        const link = node.via_column === "Invoice" ? undefined : node.via_column;
        const matches = docs.invoice_bindings.filter((b: { table: string; column: string; source_column: string | null }) =>
          b.table === scope && b.column === (link ?? node.column) && b.source_column === (link ? node.column : null));
        assert.equal(matches.length, 1, node.path);
      }
    }
    const source = template.source_code;
    if (layout.kind === "text") {
      let scope = "";
      const fields = new Set<string>();
      for (const [, tag] of source.matchAll(/\{\{([^}]+)\}\}/g)) {
        if (tag.startsWith("#")) scope = tag.slice(1) + "[].";
        else if (tag.startsWith("/")) scope = "";
        else fields.add(scope + tag);
      }
      assert.deepEqual(fields, paths);
    } else {
      for (const path of paths) assert.ok(source.includes(JSON.stringify(path)));
    }
  });
}
