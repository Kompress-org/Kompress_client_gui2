import assert from "node:assert/strict";
import test from "node:test";

import { loadSource } from "../../shared/test/loadSource.ts";
const { adjacentEditableField, firstEditableField } = loadSource("records/lib/keyboard") as typeof import("./keyboard.ts");

const fields = [
  { computed: false, filterLocked: false },
  { computed: true, filterLocked: false },
  { computed: false, filterLocked: true },
  { computed: false, filterLocked: false },
];

test("new rows start on the first editable field", () => {
  assert.equal(firstEditableField(fields), 0);
  assert.equal(firstEditableField(fields.slice(1)), 2);
  assert.equal(firstEditableField(fields.slice(1, 3)), null);
  assert.equal(firstEditableField([]), null);
});

test("forward field navigation skips computed and filter-locked fields", () => {
  assert.equal(adjacentEditableField(0, fields, 1), 3);
});

test("backward field navigation skips computed and filter-locked fields", () => {
  assert.equal(adjacentEditableField(3, fields, -1), 0);
});

test("field navigation stops at the first and last editable fields", () => {
  assert.equal(adjacentEditableField(0, fields, -1), null);
  assert.equal(adjacentEditableField(3, fields, 1), null);
});

