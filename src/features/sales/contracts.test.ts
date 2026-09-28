import test from "node:test";
import assert from "node:assert/strict";
import { attention, newQuote, parseSale, parseWorkspace, subtract, SaleKind, SaleState } from "./contracts.ts";

test("quantity differences preserve precision beyond JavaScript numbers", () => {
  assert.equal(subtract("9007199254740993.000000000000000001", "9007199254740993"), "0.000000000000000001");
  assert.equal(subtract("10.00", "0"), "10");
  assert.equal(subtract("0", "0.01"), "-0.01");
  assert.throws(() => subtract("1e4", "0"));
});
test("wire contract rejects unknown states, numeric money and noncanonical dates", () => {
  const quote = newQuote("2026-09-28", "EUR");
  quote.id = "q:9007199254740993"; quote.revision = "1";
  assert.equal(parseSale(quote).id, "q:9007199254740993");
  assert.throws(() => parseSale({ ...quote, state: 99 }));
  assert.throws(() => parseSale({ ...quote, total: 1.2 }));
  assert.throws(() => parseSale({ ...quote, date: "28-09-2026" }));
  assert.throws(() => parseSale({ ...quote, date: "2026-02-30" }));
  assert.throws(() => parseWorkspace({ sales: [quote], settings: null, tables: [], enabled_modules: [], next_after_id: "", today: "yesterday" }));
});
test("attention identifies unbilled deliveries and overdue partial orders", () => {
  const order = newQuote("2026-09-28", "EUR"); order.kind = SaleKind.Order; order.state = SaleState.Confirmed;
  order.lines[0].quantity = "10";
  order.progress = [{ line_id: order.lines[0].id, delivered: "6", invoiced: "4", state: 1 }];
  assert.equal(attention(order, "2026-09-28"), true);
  order.progress[0].invoiced = "6";
  assert.equal(attention(order, "2026-09-28"), false);
  order.promised_date = "2026-09-27";
  assert.equal(attention(order, "2026-09-28"), true);
  order.state = SaleState.Cancelled;
  assert.equal(attention(order, "2026-09-28"), false);
});
test("unavailable progress is never shown as an all-clear order", () => {
  const order = newQuote("2026-09-28", "EUR"); order.kind = SaleKind.Order; order.state = SaleState.Confirmed;
  order.progress = [{ line_id: order.lines[0].id, delivered: "0", invoiced: "0", state: 2 }];
  assert.equal(attention(order, "2026-09-28"), true);
});
