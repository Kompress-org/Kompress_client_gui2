import assert from "node:assert/strict";
import test from "node:test";
import { allowedFieldValues } from "./fieldChoices.ts";

test("server option aliases become table choices without changing the public write values", () => {
  const validation = { data_key: "Renamed publication", required: true, locked: false,
    allowed_values: { values: ["In preparation", "Available", "Withdrawn"], allow_empty: false, case_insensitive: false } };
  assert.deepEqual(allowedFieldValues(validation), ["In preparation", "Available", "Withdrawn"]);
  assert.deepEqual(allowedFieldValues({ ...validation, required: false,
    allowed_values: { ...validation.allowed_values, allow_empty: true } }), ["", "In preparation", "Available", "Withdrawn"]);
  assert.deepEqual(allowedFieldValues({ ...validation, allowed_values: { ...validation.allowed_values, allow_empty: true } }), validation.allowed_values.values);
  assert.equal(allowedFieldValues({ ...validation, allowed_values: null }), null);
  assert.equal(allowedFieldValues(undefined), null);
});
