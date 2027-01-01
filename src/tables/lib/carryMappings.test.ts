import assert from "node:assert/strict";
import test from "node:test";
import { carryDestinations, carryFieldsFor, carryRuleDifferences, carryRulesFingerprint, carrySourceValues, type CarryTransfer } from "./carryMappings.ts";
import { applyCarryMappings, beginNewRow, createEmptyFormState, syncBaseline, type FieldDefinition } from "../../records/lib/state.ts";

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
  state.carry.effective = [{ destination: { kind: "this" }, fields: { description: { rule: "increment", source: "number" } } }];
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

test("child destinations are listed without a saved parent and source projections are rejected", () => {
  const state = form();
  state.fields[3].childReference = { table: "items", column: "order_id", profile: "billing" };
  state.childReferenceFields.add(3);
  state.fields[0].linkTargetTable = "customers";
  assert.deepEqual(carryDestinations(state).map((item) => item.destination), [
    { kind: "this" },
    { kind: "parent", link_column: "number" },
    { kind: "child", table: "items", link_column: "order_id" },
  ]);
  assert.throws(() => carrySourceValues(state, { description: { rule: "copy", source: "parent_id" } }), /Invalid carry source/);
  state.id = "";
  assert.equal(carryDestinations(state).some((item) => item.destination.kind === "child"), true);
});

test("removing a mapping restores the untouched new-entry default", () => {
  const state = form();
  state.carry.effective = [{ destination: { kind: "this" }, fields: { description: { rule: "copy", source: "number" } } }];
  beginNewRow(state);
  assert.equal(state.values[1], "INV-009");
  state.carry.effective = [];
  beginNewRow(state);
  assert.equal(state.values[1], "");
});

test("editable quantity fields accept mappings over their new-row zero default", () => {
  const state = form();
  state.quantityLedgerFields.add(2);
  state.carry.effective = [{ destination: { kind: "this" }, fields: { amount: { rule: "copy", source: "amount" } } }];
  beginNewRow(state);
  assert.equal(state.values[2], "12");
  state.carry.effective = [];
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

test("typed destinations match links by their full display names", () => {
  const transfers: CarryTransfer[] = [
    { destination: { kind: "child", table: "Warehouse", link_column: "Order" }, fields: { Type: { rule: "clear" } } },
    { destination: { kind: "child", table: "Warehouse", link_column: "A/Order" }, fields: { Type: { rule: "sticky" } } },
    { destination: { kind: "parent", link_column: "A/Order" }, fields: { Type: { rule: "copy", source: "Type" } } },
  ];
  assert.deepEqual(carryFieldsFor(transfers, { kind: "child", table: "Warehouse", link_column: "Order" }), { Type: { rule: "clear" } });
  assert.deepEqual(carryFieldsFor(transfers, { kind: "child", table: "Warehouse", link_column: "A/Order" }), { Type: { rule: "sticky" } });
  assert.deepEqual(carryFieldsFor(transfers, { kind: "parent", link_column: "A/Order" }), { Type: { rule: "copy", source: "Type" } });
  assert.equal(carryRulesFingerprint(transfers), carryRulesFingerprint([...transfers].reverse()));
});

test("rules of two people are compared field by field, also in destinations only one of them has", () => {
  const same: CarryTransfer = { destination: { kind: "this" }, fields: { number: { rule: "increment", source: "number" }, amount: { rule: "copy", source: "amount" } } };
  const child: CarryTransfer = { destination: { kind: "child", table: "lines", link_column: "order" }, fields: { note: { rule: "sticky" } } };
  const edited: CarryTransfer = { destination: { kind: "this" }, fields: { number: { rule: "increment", source: "number" }, amount: { rule: "copy", source: "total" } } };
  assert.deepEqual(carryRuleDifferences([same, child], [edited]), [
    { destination: same.destination, field: "amount", saved: { rule: "copy", source: "amount" }, edited: { rule: "copy", source: "total" } },
    { destination: child.destination, field: "note", saved: { rule: "sticky" }, edited: undefined },
  ]);
  assert.deepEqual(carryRuleDifferences([same], [structuredClone(same)]), []);
});
