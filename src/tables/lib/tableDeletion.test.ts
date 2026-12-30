import assert from "node:assert/strict";
import test from "node:test";
import { readRemovedNavigations } from "./tableDeletion.ts";

const navigation = {
  table_definition_id: "9007199254740993", profile_name: "global", table_name: "Customers", table_revision: "9007199254740995",
  column_id: "9007199254740997", column_name: "Invoices", link_table_definition_id: "9007199254740999",
  link_column_id: "9007199254741001", link_column_name: "Customer",
};

test("reverse navigation review preserves the host and the exact outgoing link", () => {
  const rows = [navigation, { ...navigation, column_id: "32", column_name: "Delivery invoices", link_column_id: "33",
    link_column_name: "Delivery customer" }];
  assert.deepEqual(readRemovedNavigations(rows), rows);
  assert.deepEqual(readRemovedNavigations([]), []);
});

test("reverse navigation review rejects missing, duplicate and unrelated entries", () => {
  assert.equal(readRemovedNavigations(undefined), undefined);
  assert.equal(readRemovedNavigations([navigation], "7"), undefined);
  for (const change of [{}, { profile_name: "" }, { column_id: 3 }, { link_column_id: "0" },
    { column_id: "2", link_table_definition_id: "8" }, { table_definition_id: navigation.link_table_definition_id }]) {
    assert.equal(readRemovedNavigations([navigation, { ...navigation, ...change }]), undefined);
  }
});
