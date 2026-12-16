import assert from "node:assert/strict";
import test from "node:test";
import { ownerLinks, isLinkedValueType, linkTargetsFromCatalog, projectionLinkFromColumn, projectionLinksFromColumns, projectionSourceTablesFromDetails } from "./linkProjections.ts";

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

test("owner choices keep direct aliases and exclude projections, companions and other scopes", () => {
  const columns = [
    { name: "C.Zakazky", field_type: "link(Zakazka)", link_mode: 1, required: true },
    { name: "col_42", field_type: "link(Zakazka)", link_mode: 0 },
    { name: "Foreign", field_type: "link(shared)" },
    { name: "Generated", field_type: "link(Zakazka)", generated: true },
    { name: "Linked", field_type: "link(Zakazka)", linked_value: { link_column: "col_42" } },
    { name: "Reverse", field_type: "child_reference", child_reference: {} },
  ];
  assert.deepEqual(ownerLinks(columns, ["zakazka"]), [
    { name: "C.Zakazky", target: "Zakazka" }, { name: "col_42", target: "Zakazka" },
  ]);
  assert.deepEqual(ownerLinks(columns, []), []);
});

test("source picker includes chained, FK, ledger and compound stored values", () => {
  const sources = projectionSourceTablesFromDetails({ tables: [{
    name: "warehouses",
    columns: [
      { name: "address.v2", field_type: "text" },
      { name: "copy", field_type: "text", linked_value: { link_column: "other", source_column: "text" } },
      { name: "stock", field_type: "numeric", quantity_ledger: true },
      { name: "flag", field_type: "boolean", boolean_ledger: 1 },
      { name: "customer", field_type: "link(customers)" },
      { name: "phone", field_type: "phone" },
      { name: "phone_ext", field_type: "phone_extension" },
      { name: "iban", field_type: "iban" },
      { name: "iban_country", field_type: "iban_country" },
      { name: "accounting", field_type: "accounting" },
      { name: "unknown", field_type: "unknown_future_type" },
    ],
  }] }, ["warehouses"]);
  assert.deepEqual(sources[0].columns.map((column) => column.name), ["address.v2", "copy", "stock", "flag", "customer", "phone", "phone_ext", "iban", "iban_country"]);
});

test("global links exclude profile-scoped system tables", () => {
  const catalog = { tables: [
    { name: "shared", global: true, table_kind: 1 },
    { name: "shared_module", global: true, table_kind: 2 },
    { name: "profile_module", global: false, table_kind: 2 },
    { name: "local", global: false, table_kind: 1 },
  ] };
  assert.deepEqual(linkTargetsFromCatalog(catalog, "", true), ["shared", "shared_module"]);
  assert.deepEqual(linkTargetsFromCatalog(catalog), ["local", "profile_module", "shared", "shared_module"]);
});


test("linked values use one field choice", () => {
  assert.equal(isLinkedValueType("from"), true);
  assert.equal(isLinkedValueType("text"), false);
});
