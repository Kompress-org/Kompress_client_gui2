import assert from "node:assert/strict";
import test from "node:test";
import { LinkMode } from "../linkMode.ts";
import { ScriptEnforcement } from "../scriptEnforcement.ts";
import type { FormTableScript } from "./scripts.ts";
import { loadSource } from "../../test/loadSource.ts";

const { buildRecordFieldDefinitions } = loadSource("lib/forms/recordFields") as typeof import("./recordFields.ts");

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

test("linked values preserve their modes and resolve explicit and fallback source tables", () => {
  const columns = [
    { name: "Customer", field_type: "link(Customers)", link_target: "Customers" },
    { name: "Street", field_type: "text", linked_value: { link_column: "Customer", source_column: "Address", mode: LinkMode.Lookup, source_table: "CustomerAddresses" } },
    { name: "Name", field_type: "text", linked_value: { link_column: "Customer", source_column: "Name", mode: LinkMode.Copied } },
  ];
  const [, street, name] = buildRecordFieldDefinitions(columns, { tables: [{ name: "Parent", columns }] }, "Parent");
  assert.deepEqual(street.linkedValue, { linkColumn: "Customer", sourceColumn: "Address", mode: LinkMode.Lookup, sourceTable: "CustomerAddresses" });
  assert.deepEqual(name.linkedValue, { linkColumn: "Customer", sourceColumn: "Name", mode: LinkMode.Copied, sourceTable: "Customers" });
});

test("client and server scripts retain metadata and existing editability", () => {
  const cases = [
    { name: "ClientStrict", clientEvaluable: true, enforcement: ScriptEnforcement.Strict, isComputed: true, overridableScript: undefined },
    { name: "ServerStrict", clientEvaluable: false, enforcement: ScriptEnforcement.Strict, isComputed: false, overridableScript: undefined },
    { name: "ClientOverridable", clientEvaluable: true, enforcement: ScriptEnforcement.Overridable, isComputed: false, overridableScript: true },
    { name: "ServerOverridable", clientEvaluable: false, enforcement: ScriptEnforcement.Overridable, isComputed: false, overridableScript: undefined },
  ];
  const scripts: FormTableScript[] = cases.map(({ name, clientEvaluable, enforcement }, id) => ({
    id, targetColumn: name, targetColumnType: "text", script: "value", description: "", displayEquation: "", dependencies: [],
    clientEvaluable, enforcement,
  }));
  const fields = buildRecordFieldDefinitions(cases.map(({ name }) => ({ name, field_type: "text" })), undefined, undefined, scripts);
  assert.deepEqual(fields.map(({ script, isComputed, overridableScript }) => ({ script, isComputed, overridableScript })),
    cases.map(({ isComputed, overridableScript }, index) => ({ script: scripts[index], isComputed, overridableScript })));
});

test("field definitions preserve unique, rounding, and ledger metadata", () => {
  const [code, amount, quantity, status] = buildRecordFieldDefinitions([
    { name: "Code", field_type: "text", unique: true, rounding: 0 },
    { name: "Amount", field_type: "money", rounding: 2 },
    { name: "Quantity", field_type: "number", quantity_ledger: true },
    { name: "Status", field_type: "boolean", boolean_ledger: 2 },
  ]);
  assert.equal(code.unique, true);
  assert.equal(code.rounded, undefined);
  assert.equal(amount.rounded, true);
  assert.equal(quantity.quantityLedger, true);
  assert.equal(status.booleanLedger, 2);
});
