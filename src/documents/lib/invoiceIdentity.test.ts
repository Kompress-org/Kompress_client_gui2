import assert from "node:assert/strict";
import test from "node:test";
import { invoiceFileStem, invoiceIdentifier } from "./invoiceIdentity.ts";

test("finds common invoice identifiers in objects and JSON", () => {
  assert.equal(invoiceIdentifier({ invoice_number: " 2026/0042 " }), "2026/0042");
  assert.equal(invoiceIdentifier('{"documentNumber":9007199254740991}'), "9007199254740991");
  assert.equal(invoiceIdentifier({ customer: "Example" }), "");
});

test("builds portable bounded invoice file stems", () => {
  assert.equal(invoiceFileStem("sales invoice", "17", { number: "2026/0042:final" }), "sales-invoice-2026-0042-final");
  assert.equal(invoiceFileStem("invoice", "17", {}), "invoice-17");
  assert.ok(invoiceFileStem("invoice", "", { number: "x".repeat(200) }).length <= 120);
});
