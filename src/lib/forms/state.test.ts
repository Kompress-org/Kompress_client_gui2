import assert from "node:assert/strict";
import test from "node:test";
import { carrySourceFromSavedRow } from "./carrySource.ts";
import { createEmptyFormState, nextRowFromCommitted, type FormStateShape } from "./state.ts";

test("an inserted row is the carry source for Save & next", () => {
  const draft = {
    id: "",
    fields: [{ dataKey: "description" }],
    values: ["saved value"],
  } as FormStateShape;
  const inserted = { ...draft, id: "41" };

  assert.equal(carrySourceFromSavedRow(draft), null);
  assert.deepEqual(carrySourceFromSavedRow(inserted), { description: "saved value" });
});

test("Save & next creates a new row carrying the inserted row", () => {
  const committed = createEmptyFormState("profile", "orders", [{
    originalDisplayName: "Description",
    displayName: "Description",
    dataKey: "description",
    dataType: "text",
    isLink: false,
    isComputed: false,
  }], { carryRules: { description: "copy" } });
  committed.id = "41";
  committed.values[0] = "saved value";

  const next = nextRowFromCommitted(committed);

  assert.equal(next.id, "");
  assert.equal(next.values[0], "saved value");
  assert.deepEqual(next.lastRowValues, { description: "saved value" });
});
