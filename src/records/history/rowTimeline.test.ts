import assert from "node:assert/strict";
import test from "node:test";
import { compareFields, fieldsAtPosition, type TimelineField } from "./timelineFields.ts";

const stock: TimelineField = {
  key: "9223372036854775807", name: "Qty", currentName: "Stock",
  fieldType: "integer", value: "115", currency: null, unavailable: false,
};

test("a reference uses the captured ledger balance without changing the saved record", () => {
  const removed = { ...stock, key: "2", currentName: null, name: "Stock" };
  const added = { ...stock, key: "3", unavailable: true };
  const fields = fieldsAtPosition([stock, removed, added], { Stock: "0" });
  assert.equal(fields[0].value, "0");
  assert.equal(stock.value, "115");
  assert.equal(fields[1], removed);
  assert.equal(fields[2], added);
});

test("comparison aligns renamed fields by stable id and separates a reused name", () => {
  const [renamed, added] = compareFields([stock], [{ ...stock, name: "Stock" }, { ...stock, key: "2" }]);
  assert.equal(renamed.first?.name, "Qty");
  assert.equal(renamed.second?.name, "Stock");
  assert.equal(renamed.changed, true);
  assert.equal(added.first, undefined);
  assert.equal(added.second?.name, "Qty");
});

test("an absent column is distinct from a saved null", () => {
  const empty = { ...stock, value: null };
  assert.equal(compareFields([empty], [{ ...empty, unavailable: true }])[0].changed, true);
  assert.equal(compareFields([empty], [empty])[0].changed, false);
});
