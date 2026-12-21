import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { calculate, orderMapping, populate, type Columns } from "./draft.ts";

// Use the published table names and wire values, with synthetic records.
// A test-only copy of CellKind previously hid an ERP money/date mismatch.
test("Rok 2017 draft uses the saved buyer, the order line's own price and the declared currency", () => {
  const root = process.env.KOMPRESS_ROOT ?? fileURLToPath(new URL("../../../../../", import.meta.url));
  const proto = readFileSync(join(root, "common/proto/common.proto"), "utf8");
  const kind = (name: string) => {
    const match = proto.match(new RegExp("CELL_KIND_" + name + "\\s*=\\s*(\\d+)"));
    assert.ok(match, name);
    return Number(match[1]);
  };
  const profile = JSON.parse(readFileSync(join(root, "profile_export1/rok_2017_prod/rok_2017_prod11.kompress-profile.json"), "utf8"));
  const table = (name: string) => profile.tables.find((t: { name: string }) => t.name === name);
  const columns = (name: string) => table(name).columns.map((c: { name: string }) => ({ name: c.name, cell_kind: kind("TEXT") }));
  const mapping = orderMapping();
  assert.equal(table(mapping.detail).lifecycle_policy.owner_link_column, mapping.owner);
  const orderColumns: Columns = { direct: columns(mapping.source), linked: { Odberatel: columns("adresar") } };
  const lineColumns: Columns = { direct: columns(mapping.detail), linked: {} };
  orderColumns.direct.find(c => c.name === "Datum")!.cell_kind = kind("TEMPORAL");
  const price = lineColumns.direct.find(c => c.name === "JPC")!;
  price.cell_kind = kind("MONEY");
  price.currency = "EUR";
  mapping.header["Delivery date"] = { kind: "column", column: "Datum" };
  mapping.header["Buyer reference"] = { kind: "column", column: "Obj" };
  mapping.lines.Unit = { kind: "constant", value: "H87" };
  mapping.lines["VAT category"] = { kind: "constant", value: "S" };
  const order = {
    data: { id: "8", "C.Faktury": "VF8", Datum: "2026-12-10", Obj: "PO-8" },
    resolved_links: { Odberatel: { status: 0, saved: { data: {
      Nazov: "Buyer", DIC: "2020123456", ICO: "12345678", "IC DPH": "", Ulica: "Hlavná 1", Mesto: "Košice", PSC: "04001", Stat: "SK",
    } } } },
  };
  const line = { data: { id: "17", "C.Zakazky": "8", Tovar: "Chair", PocetMJ: "2", JPC: "10.00", "DPH %": "23", Mena: "USD" } };
  const load = () => populate(mapping, order, [line], orderColumns, lineColumns);
  const draft = load();
  assert.equal(draft.buyer.Name, "Buyer");
  assert.equal(draft.header["Delivery date"], "2026-12-10");
  Object.assign(draft.header, { "Issue date": "2026-12-10", "Payment terms": "14 days" });
  Object.assign(draft.seller, { Name: "Seller", "Tax ID": "2020654321", "VAT ID": "SK2020654321", Street: "Park 1", City: "Nitra", "Postal code": "94901" });
  const result = calculate(draft);
  assert.equal(result.totals["Payable amount"], 2460n);
  assert.equal(result.lines[0].row["Source record"], "17");
  price.currency = "";
  assert.throws(load, /erp-currency/);
  price.cell_kind = kind("UNSPECIFIED");
  price.currency_column = "Mena";
  assert.throws(load, /erp-currency/);
  line.data.Mena = "EUR";
  assert.equal(load().lines[0]["Unit price"], "10.00");
});
