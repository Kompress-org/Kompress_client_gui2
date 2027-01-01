import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";

const { buildRecordFieldDefinitions } = loadSource("records/lib/recordFields") as typeof import("../lib/recordFields.ts");
const { hydrateSavedLinks } = loadSource("records/lib/linkVersions") as typeof import("../lib/linkVersions.ts");
const { createEmptyFormState, setFieldValue } = loadSource("records/lib/state") as typeof import("../lib/state.ts");
const { clearLinksOutsideScope, linkScope } = loadSource("records/linkScope/linkScope") as typeof import("./linkScope.ts");

const text = (name: string) => ({ name, field_type: "text" });
const link = (name: string, target: string) => ({ name, field_type: `link(${target})`, link_target: target });

const tables = [
  { name: "Firm", columns: [text("Name")] },
  { name: "Address", columns: [link("Owner", "Firm"), text("Street")] },
  { name: "Order", columns: [link("Customer", "Firm"), {
    ...link("Address", "Address"), link_conditions: [{ linked_column: "Owner", own_column: "Customer" }],
  }, { ...text("Street"), linked_value: { link_column: "Address", source_column: "Street" } }, text("Calculated")] },
  { name: "Reordered", columns: [{
    ...link("Address", "Address"), link_conditions: [{ linked_column: "Owner", own_column: "Buyer" }],
  }, link("Seller", "Firm"), link("Buyer", "Firm")] },
  // The courier is a firm too, but not the one the order belongs to.
  { name: "Shipment", columns: [link("Courier", "Firm"), link("Order", "Order")] },
];

function form(table: string, values: Record<string, string>) {
  const fields = buildRecordFieldDefinitions(tables.find((item) => item.name === table)!.columns, { tables }, table);
  const state = createEmptyFormState("firm", table, fields);
  state.values = fields.map((field) => values[field.dataKey] ?? "");
  state.baselineValues = [...state.values];
  return state;
}
const value = (state: ReturnType<typeof form>, key: string) => state.values[state.fields.findIndex((field) => field.dataKey === key)];

test("a link follows the declared field in either order", () => {
  const order = form("Order", { Customer: "7" });
  order.linkDisplayMap[0] = "Buyer Ltd";
  assert.deepEqual(linkScope(order, "Address"), [{ kind: "column", column: "Owner", value: "7", exact: true, display: "Buyer Ltd" }]);
  assert.deepEqual(linkScope(form("Order", {}), "Address"), []);
  assert.deepEqual(linkScope(order, "Customer"), []);
  assert.deepEqual(linkScope(form("Reordered", { Seller: "9", Buyer: "7" }), "Address"),
    [{ kind: "column", column: "Owner", value: "7", exact: true, display: "7" }]);
});

test("no relation means no filtering even with a single matching link", () => {
  const shipment = form("Shipment", { Courier: "7", Order: "3" });
  shipment.hydratedLinkData = { Order: { id: "3", data: { Customer: "8" } } };
  assert.deepEqual(linkScope(shipment, "Order"), []);
  clearLinksOutsideScope(shipment, 0, []);
  assert.equal(value(shipment, "Order"), "3");
});

test("changing the customer clears a loaded mismatch, its copied values and dependent scripts", () => {
  const order = form("Order", { Customer: "7", Address: "3", Street: "Old street 1", Calculated: "old" });
  order.hydratedLinkData = { Address: { id: "3", data: { Owner: "7", Street: "Old street 1" } } };
  setFieldValue(order, 0, "8", true);
  clearLinksOutsideScope(order, 0, [{
    id: "1", targetColumn: "Calculated", targetColumnType: "text", clientEvaluable: true, enforcement: 0,
    script: "", description: "", displayEquation: "",
    dependencies: [{ targetTable: "Address", linkColumn: "Address", nameInScript: "Address", kind: { kind: "columnAccess", column: "Street" } }],
  }]);
  assert.equal(value(order, "Address"), "");
  assert.equal(value(order, "Street"), "");
  assert.equal(value(order, "Calculated"), "");
});

test("a saved mismatch stays on opening and clears only when the declared field changes", () => {
  const order = form("Reordered", { Address: "3", Seller: "9", Buyer: "8" });
  order.resolvedLinks = { Address: { id: "3", status: "CURRENT", effective: { source_revision: "1", data: { Owner: "7" }, row_display_values: [] } } };
  hydrateSavedLinks(order);
  assert.equal(value(order, "Address"), "3");
  clearLinksOutsideScope(order, 1, []);
  assert.equal(value(order, "Address"), "3");
  setFieldValue(order, 2, "6", true);
  clearLinksOutsideScope(order, 2, []);
  assert.equal(value(order, "Address"), "");
});

test("matching and unloaded addresses stay", () => {
  const order = form("Order", { Customer: "8", Address: "3" });
  clearLinksOutsideScope(order, 0, []);
  assert.equal(value(order, "Address"), "3");
  order.hydratedLinkData = { Address: { id: "3", data: { Owner: "8" } } };
  clearLinksOutsideScope(order, 0, []);
  assert.equal(value(order, "Address"), "3");
});

test("emptying the customer or locking the address leaves a loaded address alone", () => {
  const order = form("Order", { Address: "3" });
  order.hydratedLinkData = { Address: { id: "3", data: { Owner: "7" } } };
  clearLinksOutsideScope(order, 0, []);
  assert.equal(value(order, "Address"), "3");
  order.activeFilter = { freeQuery: "", lockedValues: { Address: "3" } };
  setFieldValue(order, 0, "8", true);
  clearLinksOutsideScope(order, 0, []);
  assert.equal(value(order, "Address"), "3");
});
