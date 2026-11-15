import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../test/loadSource.ts";

const { buildRecordFieldDefinitions } = loadSource("lib/forms/recordFields") as typeof import("./recordFields.ts");

test("each child link gets a distinct read-only count field", () => {
  const children = [{ table: "Child", column: "first" }, { table: "Child", column: "second" }];
  const fields = buildRecordFieldDefinitions([], { tables: [{ name: "Parent", child_references: children }] }, "Parent");
  assert.deepEqual(fields.map((field) => ({
    dataKey: field.dataKey,
    childReference: field.childReference,
    originalDisplayName: field.originalDisplayName,
    displayName: field.displayName,
    dataType: field.dataType,
    isLink: field.isLink,
    isComputed: field.isComputed,
  })), children.map((child) => ({
    dataKey: `__child_${child.table}_${child.column}`,
    childReference: child,
    originalDisplayName: "Child",
    displayName: "Child [ch]",
    dataType: "count",
    isLink: false,
    isComputed: true,
  })));
});

test("missing child references produce no child fields", () => {
  assert.deepEqual(buildRecordFieldDefinitions([], { tables: [{ name: "Parent" }] }, "Parent"), []);
});

test("copied value fields are labelled as copied", () => {
  const columns = [{ name: "Amount", field_type: "text", linked_value: { link_column: "Account", source_column: "Name" } }];
  const [field] = buildRecordFieldDefinitions(columns, { tables: [{ name: "Parent", columns }] }, "Parent");
  assert.equal(field.displayName, "Amount [linked copied]");
  assert.equal(field.linkedValue?.kind, 0);
});


test("lookup fields retain their source kind and stay read-only", () => {
  const columns = [{ name: "Address", field_type: "text", linked_value: { link_column: "Customer", source_column: "Street", kind: 1 } }];
  const [field] = buildRecordFieldDefinitions(columns, { tables: [{ name: "Parent", columns }] }, "Parent");
  assert.equal(field.displayName, "Address [linked]");
  assert.equal(field.isComputed, true);
  assert.deepEqual(field.linkedValue, { linkColumn: "Customer", sourceColumn: "Street", kind: 1 });
});
