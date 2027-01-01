import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";

const { GLOBAL_TABLES } = loadSource("tables/table_kind_filter/hiddenTableKinds") as typeof import("../../tables/table_kind_filter/hiddenTableKinds");
const { documentTables } = loadSource("documents/lib/documentTables") as typeof import("./documentTables");
const { ManagedTableKind } = loadSource("shared/utils/protocolEnums") as typeof import("../../shared/utils/protocolEnums");
const { Dynamic, SystemEditable, SystemLocked } = ManagedTableKind;

type Options = Parameters<typeof documentTables>[0];
const tree: Options["tree"] = { profiles: [
  { name: "firma", tables: [
    { name: "orders", table_kind: Dynamic }, { name: "invoices", table_kind: SystemEditable }, { name: "audit", table_kind: SystemLocked },
    { name: "doc_runs", table_kind: Dynamic }, { name: "partners", table_kind: SystemEditable, global: true },
  ] },
] };
const documents: Options["documents"] = [{ source_records: [
  { profile_name: "firma", table_name: "invoices", record_id: "1" }, { profile_name: "firma", table_name: "audit", record_id: "2" },
  { profile_name: "global", table_name: "partners", record_id: "3" }, { profile_name: "firma", table_name: "deleted", record_id: "4" },
  { profile_name: "other", table_name: "foreign", record_id: "5" },
] }];
const list = (hidden: Options["hidden"], inUse: string[] = []) => documentTables({ tree, profile: "firma", shared: "global", documents, inUse, hidden });

test("loaded documents do not bring hidden tables back", () => {
  assert.deepEqual(list([SystemLocked]), ["deleted", "invoices", "orders", "partners"]);
  assert.deepEqual(list([SystemEditable, SystemLocked]), ["deleted", "orders"]);
  assert.deepEqual(list([]), ["audit", "deleted", "invoices", "orders", "partners"]);
});

test("documents made from global tables do not bring them back while Global is off", () => {
  assert.deepEqual(list([GLOBAL_TABLES]), ["audit", "deleted", "invoices", "orders"]);
  assert.deepEqual(list([GLOBAL_TABLES], ["partners"]), ["audit", "deleted", "invoices", "orders", "partners"]);
  const unknown: Options["documents"] = [{ source_records: [{ profile_name: "global", table_name: "removed", record_id: "6" }] }];
  const sources = (hidden: Options["hidden"]) => documentTables({ tree: { profiles: [] }, profile: "firma", shared: "global", documents: unknown, inUse: [], hidden });
  assert.deepEqual(sources([]), ["removed"]);
  assert.deepEqual(sources([GLOBAL_TABLES]), []);
});

test("the table the documents are narrowed by stays listed", () => {
  assert.deepEqual(list([SystemEditable, SystemLocked], ["", "audit"]), ["audit", "deleted", "orders"]);
});
