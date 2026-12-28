import assert from "node:assert/strict";
import test from "node:test";
import type { ColumnInfo } from "../../tables/api.ts";
import { loadSource } from "../../shared/test/loadSource.ts";

const { buildRecordFieldDefinitions } = loadSource("records/lib/recordFields") as typeof import("./recordFields.ts");

test("child references keep their server order and aliases for distinct links to the same table", () => {
  const first = { profile_name: "billing", table_name: "Child", link_column: "first" };
  const second = { profile_name: "billing", table_name: "Child", link_column: "second" };
  const columns = [
    { name: "Incoming", field_type: "child_reference", data_type: "BIGINT", child_reference: first },
    { name: "Description", field_type: "text" },
    { name: "Outgoing", field_type: "child_reference", data_type: "BIGINT" },
  ];
  const details = { tables: [{ name: "Parent", columns: [{ ...columns[2], child_reference: second }] }] };
  const fields = buildRecordFieldDefinitions(columns, details, "Parent");
  assert.deepEqual(fields.map((field) => field.dataKey), ["Incoming", "Description", "Outgoing"]);
  assert.deepEqual(fields.filter((field) => field.childReference), [
    {
      dataKey: "Incoming", originalDisplayName: "Incoming", displayName: "Incoming [ch]",
      fieldType: "child_reference", dataType: "count", isLink: false, isComputed: true,
      childReference: { table: "Child", column: "first", profile: "billing" },
    },
    {
      dataKey: "Outgoing", originalDisplayName: "Outgoing", displayName: "Outgoing [ch]",
      fieldType: "child_reference", dataType: "count", isLink: false, isComputed: true,
      childReference: { table: "Child", column: "second", profile: "billing" },
    },
  ]);
});

test("child references hidden from forms are omitted", () => {
  const columns = [
    { name: "Hidden", field_type: "child_reference", child_reference: { profile_name: "billing", table_name: "Child", link_column: "first" } },
    { name: "Visible", fieldType: "child_reference", childReference: { profileName: "billing", tableName: "Child", linkColumn: "second" } },
  ];
  const details = { tables: [{ name: "Parent", columns, column_behaviors: { Hidden: { hidden_from_forms: true } } }] };
  const fields = buildRecordFieldDefinitions(columns, details, "Parent");
  assert.deepEqual(fields.map((field) => [field.dataKey, field.childReference]), [
    ["Visible", { table: "Child", column: "second", profile: "billing" }],
  ]);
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

test("linked fields preserve each projection mode even when they share the same source link", () => {
  const columns = [0, 1].map((mode) => ({
    name: `Address${mode}`, field_type: "text", linked_value: { link_column: "Customer", source_column: "Street", mode },
  }));
  const fields = buildRecordFieldDefinitions(columns, { tables: [{ name: "Parent", columns }] }, "Parent");
  assert.deepEqual(fields.map((field) => field.linkedValue?.mode), [0, 1]);
});

test("buildRecordFieldDefinitions attaches kompress_app columnInfo by column name", () => {
  const info: ColumnInfo = {
    name: "Amount", declared_type: "money", storage_type: "NUMERIC", origin: "plain", filter_category: "editable",
    editability: "editable", link_target: null, link_mode: null, link_display_script: null, coupled_linked_columns: [], linked_value: null,
    script: null, used_by: [], child_reference: null, unique: false, rounded: true, quantity_ledger: false,
    boolean_ledger: null, fixed_currency: null, validation: null, carry: null,
  };
  const [amount, note] = buildRecordFieldDefinitions(
    [{ name: "Amount", field_type: "money" }, { name: "Note", field_type: "text" }],
    undefined, undefined, [], [info],
  );
  assert.deepEqual(amount.columnInfo, info);
  assert.equal(note.columnInfo, undefined);
});

test("an overridable copied value stays editable and keeps its label", () => {
  const columns = [{ name: "Address", field_type: "text", linked_value: { link_column: "Customer", source_column: "Street", overridable: true } }];
  const [field] = buildRecordFieldDefinitions(columns, { tables: [{ name: "Parent", columns }] }, "Parent");
  assert.equal(field.displayName, "Address [linked]");
  assert.equal(field.isComputed, false);
  assert.deepEqual(field.linkedValue, { linkColumn: "Customer", sourceColumn: "Street", overridable: true });
});

test("a ledger keeps its words without an editable posting or access to the writer", () => {
  const column = { name: "State", field_type: "enum_ledger(e, s, fs!)", enum_options: ["e", "s", "fs"] };
  const [field] = buildRecordFieldDefinitions([column], { tables: [{
    name: "Orders", columns: [column], column_behaviors: { State: { enum_labels: { s: "Zrušiť", fs: "Odoslané" } } },
  }] }, "Orders");
  assert.equal(field.enumPosting, undefined);
  assert.equal(field.isComputed, true);
  assert.equal(field.enumLabels?.fs, "Odoslané");
});
