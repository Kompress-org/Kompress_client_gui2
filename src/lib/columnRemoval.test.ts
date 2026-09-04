import assert from "node:assert/strict";
import test from "node:test";
import { expandedRemovalIds } from "./columnRemoval.ts";

const columns = [
  { column_id: "1", name: "primary.link", generated_from: "" },
  { column_id: "2", name: "secondary.link", generated_from: "" },
  { column_id: "3", name: "Address", generated_from: "primary.link.address.v2", linked_value: { link_column: "primary.link", source_column: "address.v2" } },
  { column_id: "4", name: "Other address", generated_from: "secondary.link.address.v2", linked_value: { link_column: "secondary.link", source_column: "address.v2" } },
];

test("removing a linked-value column leaves its FK and the other copies intact", () => {
  assert.deepEqual(expandedRemovalIds(columns, [3]), [3]);
});

test("removing an FK includes only its own dependent linked-value columns", () => {
  assert.deepEqual(expandedRemovalIds(columns, [1]), [1, 3]);
  assert.deepEqual(expandedRemovalIds(columns, [2]), [2, 4]);
});

test("unknown column identities are rejected", () => {
  assert.equal(expandedRemovalIds(columns, [5]), null);
});
