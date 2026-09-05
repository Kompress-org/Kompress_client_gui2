import assert from "node:assert/strict";
import test from "node:test";
import { carryDestinations, carrySourceValues } from "./carryMappings.ts";
import { applyCarryMappings, beginNewRow, createEmptyFormState, syncBaseline, type FieldDefinition } from "./state.ts";

function form() {
  const fields: FieldDefinition[] = ["number", "description", "amount", "parent_id"].map((key) => ({
    dataKey: key, displayName: key, originalDisplayName: key, dataType: key === "amount" ? "numeric" : "text", isLink: false, isComputed: false,
  }));
  const state = createEmptyFormState("sales", "orders", fields);
  state.id = "42";
  state.values = ["INV-009", "Delivery", "12", "7"];
  syncBaseline(state);
  return state;
}

test("same-table cross-field increment is stable when a new entry is restarted", () => {
  const state = form();
  state.carryTransfers = { self: { description: { source: "number", rule: "+1" } } };
  beginNewRow(state);
  assert.equal(state.values[1], "INV-010");
  assert.equal(state.hasUnsavedChanges, true);
  beginNewRow(state);
  assert.equal(state.values[1], "INV-010");
  assert.deepEqual(state.stickyValues, {});
});

test("copy can map different fields without changing the source", () => {
  const source = form();
  const mappings = { description: { source: "number", rule: "copy" as const } };
  const target = form();
  beginNewRow(target);
  applyCarryMappings(target, mappings, carrySourceValues(source, mappings));
  assert.equal(target.values[1], "INV-009");
  assert.equal(source.values[1], "Delivery");
});

test("invalid or locked destinations reject the entire mapping before writing", () => {
  const state = form();
  state.activeFilter = { freeQuery: "", lockedValues: { parent_id: "42" } };
  beginNewRow(state);
  const before = [...state.values];
  assert.throws(() => applyCarryMappings(state, {
    description: { rule: "copy", source: "number" }, parent_id: { rule: "clear" },
  }, { number: "INV-009" }), /locked/);
  assert.deepEqual(state.values, before);
  assert.throws(() => applyCarryMappings(state, { amount: { rule: "copy", source: "number" } }, { number: "INV-009" }));
  assert.deepEqual(state.values, before);
});

test("sticky and clear need no source and rules never become last-typed values", () => {
  const state = form();
  state.stickyValues = { description: "Last typed" };
  beginNewRow(state);
  state.values[0] = "default";
  applyCarryMappings(state, { description: { rule: "sticky" }, number: { rule: "clear" } }, {});
  assert.equal(state.values[0], "");
  assert.equal(state.values[1], "Last typed");
  assert.deepEqual(state.stickyValues, { description: "Last typed" });
});

test("child destinations require a saved parent and source projections are rejected", () => {
  const state = form();
  state.fields[3].childReference = { table: "items", column: "order_id" };
  state.childReferenceFields.add(3);
  state.fields[0].linkTargetTable = "customers";
  assert.deepEqual(carryDestinations(state).map((item) => item.key), ["self", "link:customers/number", "child:items/order_id"]);
  assert.throws(() => carrySourceValues(state, { description: { rule: "copy", source: "parent_id" } }), /Invalid carry source/);
  state.id = "";
  assert.equal(carryDestinations(state).some((item) => item.kind === "child"), false);
});

test("removing a mapping restores the untouched new-entry default", () => {
  const state = form();
  state.carryTransfers = { self: { description: { source: "number", rule: "copy" } } };
  beginNewRow(state);
  assert.equal(state.values[1], "INV-009");
  state.carryTransfers = { self: {} };
  beginNewRow(state);
  assert.equal(state.values[1], "");
});

test("editable quantity fields accept mappings over their new-row zero default", () => {
  const state = form();
  state.quantityLedgerFields.add(2);
  state.carryTransfers = { self: { amount: { source: "amount", rule: "copy" } } };
  beginNewRow(state);
  assert.equal(state.values[2], "12");
  state.carryTransfers = { self: {} };
  beginNewRow(state);
  assert.equal(state.values[2], "0");
});

test("today respects the target field's date representation and time-only fields stay empty", () => {
  const state = form();
  state.fields[0].dataType = "date";
  state.fields[1].dataType = "time";
  beginNewRow(state);
  applyCarryMappings(state, { number: { rule: "today" }, description: { rule: "today" } }, {});
  assert.match(state.values[0], /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(state.values[1], "");
});
