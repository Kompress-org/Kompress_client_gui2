import assert from "node:assert/strict";
import test from "node:test";
import { projectionLinkFromColumn, projectionLinksFromColumns, projectionSourceTablesFromDetails } from "./linkProjections.ts";

test("multiple FK columns to one table remain separate, including dotted names", () => {
  assert.deepEqual(projectionLinksFromColumns([
    { name: "primary.link", field_type: "LINK(warehouses)" },
    { name: "secondary.link", field_type: "LINK(warehouses)" },
  ]), [
    { name: "primary.link", target: "warehouses" },
    { name: "secondary.link", target: "warehouses" },
  ]);
  assert.equal(projectionLinkFromColumn({ linked_value: { link_column: "primary.link", source_column: "address.v2" } }), "primary.link");
});

test("source picker excludes linked values and ledger-backed columns", () => {
  const sources = projectionSourceTablesFromDetails({ tables: [{
    name: "warehouses",
    columns: [
      { name: "address.v2", field_type: "text" },
      { name: "copy", field_type: "text", linked_value: { link_column: "other", source_column: "text" } },
      { name: "stock", field_type: "numeric", quantity_ledger: true },
      { name: "flag", field_type: "boolean", boolean_ledger: 1 },
    ],
  }] }, ["warehouses"]);
  assert.deepEqual(sources[0].columns.map((column) => column.name), ["address.v2"]);
});
