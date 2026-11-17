import assert from "node:assert/strict";
import test from "node:test";
import { blueprintTableDependencies, blueprintTableStatus } from "./blueprintDraft.ts";

const column = (physical: string, name: string, type = "TEXT", extra = {}) => ({
  physical_name: physical, display_name: name, field_type: type, ...extra,
});
const table = (name: string, columns: any[], extra = {}): any => ({
  name, global: false, columns,
  columns_json: columns.map((entry) => ({ name: entry.display_name, field_type: entry.field_type, required: false, rounding: 0, currency: "", quantity_ledger: false, boolean_ledger: 0, link_mode: 0 })),
  indexes_json: [], row_display_columns: [], links: [], projections: [], scripts: [], ...extra,
});
const blueprint = (tables: any[]) => ({
  format: "komp-ac-profile-blueprint", version: 4,
  profile: { accounting_currency: "EUR" }, modules: [], module_tables: [], reports: [], tables,
});

test("dependencies leave out the table itself and its accounting account", () => {
  const customers = table("customers", [column("8", "Customer name")], { global: true });
  const invoices = table("invoices", [column("1", "Customer", "link(customers)")], {
    links: [{ physical_column: "1", target_table: "customers", target_global: true, mode: "Lookup" }],
  });
  assert.deepEqual(blueprintTableDependencies(invoices), ["global.customers"]);
  assert.deepEqual(blueprintTableDependencies(invoices, [{ name: "customers", profile: "", global: true }]), []);
  assert.deepEqual(blueprintTableDependencies(customers), []);
  const journal = table("journal", [column("account_id", "Account", "link(ledger_accounts)")], {
    accounting: { name: "1", tax_point_date: "2", debit: "3", credit: "4", account: "account_id" },
    links: [{ physical_column: "account_id", target_table: "ledger_accounts", target_global: false, mode: "Lookup" }],
  });
  assert.deepEqual(blueprintTableDependencies(journal), []);
});

test("a table created from a blueprint is complete on return, including an adjusted name", () => {
  const source = { blueprint: blueprint([table("notes", [])]), filePath: "notes.komp-ac-profile.json", target: "billing", returnTo: "/profile-settings",
    created: { 0: { name: "my_notes", profile: "billing", global: false } } };
  assert.deepEqual(blueprintTableStatus(source, 0, "billing").existing, source.created[0]);
  assert.deepEqual(blueprintTableStatus(source, 0, "billing", [source.created[0]]).existing, source.created[0]);
  assert.equal(blueprintTableStatus(source, 0, "another_profile").existing, undefined);
  assert.equal(blueprintTableStatus(source, 0, "billing", []).existing, undefined);
});

test("existing destination tables satisfy blueprint entries without session history", () => {
  const source = { blueprint: blueprint([table("Notes", [])]), target: "billing", returnTo: "/profile-settings" };
  const existing = { name: "notes", profile: "billing", global: false };
  assert.deepEqual(blueprintTableStatus(source, 0, "billing", [existing]).existing, existing);
  assert.equal(blueprintTableStatus(source, 0, "other", [existing]).existing, undefined);
  assert.equal(blueprintTableStatus(source, 0, "billing", [{ ...existing, global: true }]).existing, undefined);
});

test("shared tables remain available when switching destination profiles", () => {
  const source = { blueprint: blueprint([table("countries", [], { global: true })]), target: "billing", returnTo: "/profile-settings",
    created: { 0: { name: "countries", profile: "", global: true } } };
  assert.deepEqual(blueprintTableStatus(source, 0, "other").existing, source.created[0]);
  const existing = { name: "countries", profile: "global", global: true };
  assert.deepEqual(blueprintTableStatus(source, 0, "other", [existing]).existing, existing);
});

test("created dependencies are satisfied while remaining tables can still be created", () => {
  const orders = table("orders", [], { links: [
    { physical_column: "1", target_table: "customers", target_global: false, mode: "Lookup" },
    { physical_column: "2", target_table: "countries", target_global: true, mode: "Lookup" },
  ] });
  const source = { blueprint: blueprint([table("customers", []), orders]), target: "billing", returnTo: "/profile-settings",
    created: { 0: { name: "customers", profile: "billing", global: false } } };
  assert.deepEqual(blueprintTableStatus(source, 1, "billing"), { existing: undefined, dependencies: ["global.countries"] });
  assert.deepEqual(blueprintTableStatus(source, 1, "billing", [source.created[0], { name: "countries", profile: "global", global: true }]),
    { existing: undefined, dependencies: [] });
  assert.deepEqual(blueprintTableStatus(source, 1, "other").dependencies, ["customers", "global.countries"]);
});
