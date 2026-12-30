import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";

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
const documents = [{ source_records: [
  { profile_name: "firma", table_name: "invoices" }, { profile_name: "firma", table_name: "audit" },
  { profile_name: "global", table_name: "partners" }, { profile_name: "firma", table_name: "deleted" },
  { profile_name: "other", table_name: "foreign" },
] }] as Options["documents"];
const list = (hidden: Options["hidden"], inUse: string[] = []) => documentTables({ tree, profile: "firma", shared: "global", documents, inUse, hidden });

test("loaded documents do not bring hidden tables back", () => {
  assert.deepEqual(list([SystemLocked]), ["deleted", "invoices", "orders", "partners"]);
  assert.deepEqual(list([SystemEditable, SystemLocked]), ["deleted", "orders"]);
  assert.deepEqual(list([]), ["audit", "deleted", "invoices", "orders", "partners"]);
});

test("the table the documents are narrowed by stays listed", () => {
  assert.deepEqual(list([SystemEditable, SystemLocked], ["", "audit"]), ["audit", "deleted", "orders"]);
});
