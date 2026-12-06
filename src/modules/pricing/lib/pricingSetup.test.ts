import assert from "node:assert/strict";
import test from "node:test";
import { bindingRow, saleChoices, saleTables, setupIssue, type PricingSetupForm } from "./pricingSetup.ts";

const col = (id: string, name: string, logical_type: string, currency = "") => ({ id, name, logical_type, currency });
const items = { id: "1", profile_name: "p", table_name: "items", global: false, columns: [col("10", "Name", "text")] };
const orders = { id: "2", profile_name: "p", table_name: "orders", global: false, columns: [col("20", "Order date", "date"), col("21", "Customer", "link(customers)")] };
const lines = { id: "3", profile_name: "p", table_name: "lines", global: false, columns: [
  col("30", "Item", "link(items)"), col("31", "Qty", "numeric"), col("32", "Price", "money", "EUR"), col("33", "Order", "link(orders)")] };
const tables = [items, orders, lines];

test("only tables with a link, quantity and money column are offered", () => {
  assert.deepEqual(saleTables(tables).map((table) => table.table_name), ["lines"]);
});

test("pricing dates can come from the line or through a link", () => {
  const choices = saleChoices(lines, tables);
  assert.deepEqual(choices.dates.map((date) => [date.via, date.column]), [["33", "20"]]);
  assert.deepEqual(choices.quantities.map((column) => column.id), ["31"]);
});

test("the table connection is built only with the chosen optional fields", () => {
  const date = saleChoices(lines, tables).dates[0];
  const form: PricingSetupForm = { saleTable: lines, item: "30", customer: "", quantity: "31", price: "32", date, listName: "Standard",
    missing: "allow_manual", manual: "allowed", requireReason: false };
  const row = bindingRow(form, { source: "7", policy: "8", list: "9" });
  assert.equal(row.date_link_column_id, "33");
  assert.equal("customer_column_id" in row, false);
  assert.equal(setupIssue(form), null);
  assert.equal(setupIssue({ ...form, customer: "30" }), "pricing-setup-same-column");
});
