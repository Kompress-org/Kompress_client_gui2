import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../test/loadSource.ts";

const { buildRecordFieldDefinitions } = loadSource("lib/forms/recordFields") as typeof import("./recordFields.ts");

test("each child link gets a distinct read-only count field", () => {
  const children = [{ table: "Child", column: "first", profile: "billing" }, { table: "Child", column: "second", profile: "billing" }];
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

test("linked values retain their source and stay read-only", () => {
  const columns = [{ name: "Address", field_type: "text", linked_value: { link_column: "Customer", source_column: "Street" } }];
  const [field] = buildRecordFieldDefinitions(columns, { tables: [{ name: "Parent", columns }] }, "Parent");
  assert.equal(field.displayName, "Address [linked]");
  assert.equal(field.isComputed, true);
  assert.deepEqual(field.linkedValue, { linkColumn: "Customer", sourceColumn: "Street" });
});

test("LINK fields carry the structure mode for forms and grids", () => {
  const columns = [0, 1].map((link_mode) => ({ name: `Link${link_mode}`, field_type: "link(customers)", link_target: "customers", link_mode }));
  const fields = buildRecordFieldDefinitions(columns);
  assert.deepEqual(fields.map((field) => field.linkMode), [0, 1]);
});
