import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";

const { buildRecordFieldDefinitions } = loadSource("records/lib/recordFields") as typeof import("../lib/recordFields.ts");
const { createEmptyFormState } = loadSource("records/lib/state") as typeof import("../lib/state.ts");
const { clearLinksOutsideScope, linkScope } = loadSource("records/linkScope/linkScope") as typeof import("./linkScope.ts");

const text = (name: string) => ({ name, field_type: "text" });
const link = (name: string, target: string) => ({ name, field_type: `link(${target})`, link_target: target });
const linked = (column: object, link_column: string, source_column: string) => ({ ...column, linked_value: { link_column, source_column } });

const tables = [
  { name: "Firm", columns: [text("Name"), link("Parent", "Firm")] },
  { name: "Address", columns: [link("Owner", "Firm"), text("Street")] },
  { name: "Order", columns: [link("Customer", "Firm"), link("Address", "Address"), linked(text("Street"), "Address", "Street")] },
  // The courier is a firm too, but not the one the order belongs to.
  { name: "Shipment", columns: [link("Order", "Order"), link("Courier", "Firm")] },
  { name: "Transfer", columns: [link("From", "Firm"), link("To", "Firm"), link("Address", "Address")] },
  { name: "Contract", columns: [link("Buyer", "Firm"), link("Seller", "Firm")] },
  { name: "Deal", columns: [link("Firm", "Firm"), link("Contract", "Contract")] },
  { name: "Note", columns: [link("Address", "Address"), linked(link("Owner", "Firm"), "Address", "Owner"), link("Order", "Order")] },
];

function form(table: string, values: Record<string, string>) {
  const fields = buildRecordFieldDefinitions(tables.find((item) => item.name === table)!.columns, { tables }, table);
  const state = createEmptyFormState("firm", table, fields);
  state.values = fields.map((field) => values[field.dataKey] ?? "");
  state.baselineValues = [...state.values];
  return state;
}
const value = (state: ReturnType<typeof form>, key: string) => state.values[state.fields.findIndex((field) => field.dataKey === key)];

test("a link offers only rows of the link chosen above it", () => {
  const order = form("Order", { Customer: "7" });
  order.linkDisplayMap[0] = "Buyer Ltd";
  assert.deepEqual(linkScope(order, "Address"), [{ kind: "column", column: "Owner", value: "7", exact: true, display: "Buyer Ltd" }]);
  assert.deepEqual(linkScope(form("Order", {}), "Address"), []);
  assert.deepEqual(linkScope(order, "Customer"), []);
});

test("links below, linked values and unclear matches narrow nothing", () => {
  assert.deepEqual(linkScope(form("Shipment", { Courier: "7" }), "Order"), []);
  assert.deepEqual(linkScope(form("Transfer", { From: "7", To: "8" }), "Address"), []);
  assert.deepEqual(linkScope(form("Transfer", { From: "7" }), "To"), []);
  assert.deepEqual(linkScope(form("Deal", { Firm: "7" }), "Contract"), []);
  assert.deepEqual(linkScope(form("Note", { Address: "3", Owner: "7" }), "Order"), [{ kind: "column", column: "Address", value: "3", exact: true, display: "3" }]);
});

test("changing the customer empties an address of another firm with its copied values", () => {
  const order = form("Order", { Customer: "8", Address: "3", Street: "Old street 1" });
  order.hydratedLinkData = { Address: { id: "3", data: { Owner: "7", Street: "Old street 1" } } };
  assert.deepEqual(clearLinksOutsideScope(order, 0), [1]);
  assert.equal(value(order, "Address"), "");
  assert.equal(value(order, "Street"), "");
});

test("an address already known to belong to the customer stays, an unknown one does not", () => {
  const address = { id: "3", data: { Owner: "8", Street: "New street 2" } };
  const hydrated = form("Order", { Customer: "8", Address: "3" });
  hydrated.hydratedLinkData = { Address: address };
  assert.deepEqual(clearLinksOutsideScope(hydrated, 0), []);

  const saved = form("Order", { Customer: "8", Address: "3" });
  saved.resolvedLinks = { Address: { id: "3", status: "CURRENT", saved: { version: "1", data: address.data, row_display_values: [] } } };
  assert.deepEqual(clearLinksOutsideScope(saved, 0), []);
  assert.equal(value(saved, "Address"), "3");

  assert.deepEqual(clearLinksOutsideScope(form("Order", { Customer: "8", Address: "3" }), 0), [1]);
});

test("emptying the customer or locking the address leaves the address alone", () => {
  assert.deepEqual(clearLinksOutsideScope(form("Order", { Address: "3" }), 0), []);
  const locked = form("Order", { Customer: "8", Address: "3" });
  locked.activeFilter = { freeQuery: "", lockedValues: { Address: "3" } };
  assert.deepEqual(clearLinksOutsideScope(locked, 0), []);
  assert.equal(value(locked, "Address"), "3");
});
