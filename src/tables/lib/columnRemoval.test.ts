import assert from "node:assert/strict";
import test from "node:test";
import { columnRemovalPlan, expandedRemovalIds } from "./columnRemoval.ts";

const columns = [
  { column_id: "1", name: "primary.link", generated_from: "" },
  { column_id: "2", name: "secondary.link", generated_from: "" },
  { column_id: "3", name: "Address", generated_from: "primary.link.address.v2", linked_value: { link_column: "primary.link", source_column: "address.v2" } },
  { column_id: "4", name: "Other address", generated_from: "secondary.link.address.v2", linked_value: { link_column: "secondary.link", source_column: "address.v2" } },
];

test("removing a linked-value column leaves its FK and the other copies intact", () => {
  assert.deepEqual(expandedRemovalIds(columns, ["3"]), ["3"]);
});

test("removing an FK includes only its own dependent linked-value columns", () => {
  assert.deepEqual(expandedRemovalIds(columns, ["1"]), ["1", "3"]);
  assert.deepEqual(expandedRemovalIds(columns, ["2"]), ["2", "4"]);
});

test("unknown column identities are rejected", () => {
  assert.equal(expandedRemovalIds(columns, ["5"]), null);
});

test("copied compound removal includes companions but leaves the owning FK", () => {
  const compound = [...columns,
    { column_id: "5", name: "Work.phone", generated_from: "primary.link.phone", linked_value: { link_column: "primary.link", source_column: "phone" } },
    { column_id: "6", name: "Extension", generated_from: "Work.phone", linked_value: { link_column: "primary.link", source_column: "phone_ext" } },
  ];
  assert.deepEqual(expandedRemovalIds(compound, ["5"]), ["5", "6"]);
  assert.deepEqual(expandedRemovalIds(compound, ["6"]), ["5", "6"]);
});

test("removal expands through a copied FK into its dependents", () => {
  const chained = [...columns,
    { column_id: "5", name: "copied.fk", generated_from: "primary.link.customer", linked_value: { link_column: "primary.link", source_column: "customer" } },
    { column_id: "6", name: "Customer name", generated_from: "copied.fk.name", linked_value: { link_column: "copied.fk", source_column: "name" } },
  ];
  assert.deepEqual(expandedRemovalIds(chained, ["1"]), ["1", "3", "5", "6"]);
});

test("the removal review discloses every cascaded column in the submitted IDs exactly once", () => {
  const all = [...columns,
    { column_id: "5", name: "Copied FK", generated_from: "primary.link.customer", linked_value: { link_column: "primary.link", source_column: "customer" } },
    { column_id: "6", name: "Customer", generated_from: "Copied FK.name", linked_value: { link_column: "Copied FK", source_column: "name" } },
    { column_id: "7", name: "Suffix", generated_from: "Customer", linked_value: { link_column: "Copied FK", source_column: "suffix" } },
  ];
  assert.deepEqual(columnRemovalPlan(all, ["1", "3"]), {
    ids: ["1", "3", "5", "6", "7"], selected: ["primary.link", "Address"], dependent: ["Copied FK", "Customer", "Suffix"],
  });
  assert.equal(columnRemovalPlan(all, ["404"]), null);
});

test("neighbouring column IDs past 2^53 are never taken for each other", () => {
  const wide = [
    { column_id: "9007199254740992", name: "Kept", generated_from: "" },
    { column_id: "9007199254740993", name: "Removed", generated_from: "" },
  ];
  assert.equal(Number(wide[0].column_id), Number(wide[1].column_id));
  assert.deepEqual(columnRemovalPlan(wide, ["9007199254740993"]), {
    ids: ["9007199254740993"], selected: ["Removed"], dependent: [],
  });
});
