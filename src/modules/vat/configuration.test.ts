import assert from "node:assert/strict";
import test from "node:test";
import { candidates, documentRequest, Kind, lineTables, problems, Role, selectAmount, selectChild, selectHeader, type Table } from "./configuration.ts";

const col = (name: string, kind: number, target = "", computed = false) => ({ name, kind, target, currency: "", computed });
const tables: Table[] = [
  { name: "einvoices", columns: [
    col("Delivery date", Kind.Date), col("Currency code", Kind.Text),
    ...["Line total", "Tax exclusive total", "Tax total", "Tax inclusive total", "Payable amount"].map(name => col(name, Kind.Number)),
  ] },
  { name: "einvoice_lines", columns: [
    col("Invoice", Kind.Link, "einvoices"), col("Line amount", Kind.Number, "", true),
    col("VAT rate", Kind.Number), col("VAT category", Kind.Text),
  ] },
  { name: "einvoice_vat", columns: [
    col("Invoice", Kind.Link, "einvoices"), col("Taxable amount", Kind.Number), col("Tax amount", Kind.Number),
    col("VAT rate", Kind.Number), col("VAT category", Kind.Text),
  ] },
];

test("adopts all five invoice totals and keeps the selected currency column", () => {
  const draft = selectChild(selectHeader(tables, "einvoices"), "summary", tables[2]);
  const request = documentRequest(draft);
  assert.ok(request);
  assert.equal(request.lines, "einvoice_lines");
  assert.equal(request.fixed_currency, "");
  const names = new Map(request.columns.map(c => [c.role, c.name]));
  assert.equal(names.get(Role.currency), "Currency code");
  assert.equal(names.get(Role.net), "Tax exclusive total");
  assert.equal(names.get(Role.lineTotal), "Line total");
  assert.equal(names.get(Role.payable), "Payable amount");
  assert.equal(names.get(Role.tax), "Tax total");
  assert.equal(names.get(Role.gross), "Tax inclusive total");
  assert.equal(names.get(Role.amount), "Line amount");
  assert.equal(names.has(Role.reason), false);
});

test("clears previous selections, prevents duplicate fields and excludes computed destinations", () => {
  const draft = selectHeader(tables, "einvoices");
  assert.equal(documentRequest(selectChild(draft, "lines")), null);
  draft.fields.rate = draft.fields.amount;
  assert.equal(documentRequest(draft), null);
  assert.deepEqual(candidates(tables[1], "base", "einvoices").map(c => c.name), ["VAT rate"]);
  assert.deepEqual(candidates(tables[1], "summaryOwner", "orders"), []);
});

test("lines can belong to a linked record and the server alone chooses the link", () => {
  const header = { ...tables[0], columns: [...tables[0].columns, col("Job", Kind.Link, "jobs")] };
  const items = { name: "items", columns: [col("Order", Kind.Link, "jobs"), col("Line amount", Kind.Number)] };
  const unrelated = { name: "other", columns: [col("Customer", Kind.Link, "customers")] };
  const options = [header, items, tables[1], unrelated];
  assert.deepEqual(lineTables(options, header.name), [items, tables[1]]);
  assert.deepEqual(candidates(items, "summaryOwner", header.name), []);
  for (const table of [items, tables[1]]) {
    const request = documentRequest(selectChild(selectHeader(options, header.name), "lines", table));
    assert.equal(request?.lines, table.name);
    assert.ok(!request?.columns.some(c => c.role === 3));
  }
});

test("adopts exemption reason text and code independently", () => {
  const summary = { ...tables[2], columns: [...tables[2].columns, col("Exemption reason code", Kind.Text)] };
  const draft = selectChild(selectHeader(tables, "einvoices"), "summary", summary);
  const request = documentRequest(draft);
  assert.equal(request?.columns.find(c => c.role === Role.reasonCode)?.name, "Exemption reason code");
  assert.equal(request?.columns.find(c => c.role === Role.reason), undefined);
});

test("uses a manually selected money column's currency and excludes a computed summary link", () => {
  const lines = { ...tables[1], columns: [
    ...tables[1].columns,
    { ...col("Price", Kind.Money), currency: "JPY" },
    col("Other", Kind.Link, "einvoices", true),
  ] };
  const draft = selectAmount(selectHeader(tables, "einvoices"), lines, "Price");
  assert.equal(documentRequest(draft)?.fixed_currency, "JPY");
  assert.deepEqual(candidates(lines, "summaryOwner", "einvoices").map(c => c.name), ["Invoice"]);
});

test("prefers the delivery date and offers the issue date for documents without one", () => {
  const header = { ...tables[0], columns: [col("Issue date", Kind.Date), ...tables[0].columns] };
  const draft = selectHeader([header, tables[1], tables[2]], "einvoices");
  assert.equal(draft.fields.date, "Delivery date");
  assert.equal(draft.fields.dateFallback, "Issue date");
  assert.equal(documentRequest(draft)?.columns.find(c => c.role === Role.dateFallback)?.name, "Issue date");
  const only = selectHeader([{ ...header, columns: [col("Issue date", Kind.Date)] }, tables[1]], "einvoices");
  assert.equal(only.fields.date, "Issue date");
  assert.equal(only.fields.dateFallback, "");
});

test("leaves unknown category and rate columns to the server", () => {
  const lines = { name: "items", columns: [col("Invoice", Kind.Link, "einvoices"), col("Line amount", Kind.Number), col("Description", Kind.Text)] };
  const draft = selectHeader([tables[0], lines], "einvoices");
  assert.equal(draft.fields.category, "");
  assert.equal(draft.fields.rate, "");
  const roles = documentRequest(draft)?.columns.map(c => c.role);
  assert.ok(roles);
  assert.ok(!roles.includes(Role.category) && !roles.includes(Role.rate));
});

test("names everything that is still missing", () => {
  const draft = selectHeader(tables, "einvoices");
  assert.deepEqual(problems(draft), []);
  assert.deepEqual(problems(selectChild(draft, "lines")), [{ kind: "missing", field: "lines" }]);
  const wrong = { ...draft, fixed: "EURO", fields: { ...draft.fields, date: "", currency: "", rate: draft.fields.amount } };
  assert.deepEqual(problems(wrong), [
    { kind: "missing", field: "date" }, { kind: "repeated", name: "Line amount" }, { kind: "currency" },
  ]);
  assert.equal(documentRequest(wrong), null);
});
