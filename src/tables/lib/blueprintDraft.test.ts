import assert from "node:assert/strict";
import test from "node:test";
import { blueprintCopySuggestions, blueprintTableDependencies, blueprintTableLinks, blueprintTableStatus, type BlueprintReview } from "./blueprintDraft.ts";

const table = (name: string, columns: any[] = [], extra = {}): any => ({ name, columns, ...extra });
const blueprint = (tables: any[]) => ({
  format: "kompress-profile-blueprint", version: 5, source_profile: "source",
  profile: { description: null, is_active: true }, modules: [], module_tables: [], reports: [], tables,
});

test("dependencies use declared links and families, omitting self and available tables", () => {
  const customers = table("customers", [], { global: true });
  const orders = table("orders", [
    { name: "Customer", field_type: "link(customers)" },
    { name: "Parent", field_type: "link(orders)" },
    { name: "City", linked_value: { link_column: "Customer", source_column: "City" } },
  ], { root_table: "invoices" });
  assert.deepEqual(blueprintTableDependencies(orders, [], [customers, orders]), ["global.customers", "invoices"]);
  assert.deepEqual(blueprintTableDependencies(orders, [{ name: "customers", profile: "", global: true }]), ["invoices"]);
  assert.deepEqual(blueprintTableLinks(orders, [customers, table("customers")])[0],
    { column: "Customer", target_table: "customers", target_global: false });
  assert.deepEqual(blueprintTableDependencies(table("journal", [{ name: "Posting", field_type: "accounting" }])), []);
});

test("a table created from a blueprint is complete on return, including an adjusted name", () => {
  const source = { blueprint: blueprint([table("notes", [])]), filePath: "notes.kompress-profile.json", target: "billing", returnTo: "/profile-settings",
    created: { 0: { name: "my_notes", profile: "billing", global: false } } };
  assert.deepEqual(blueprintTableStatus(source, 0, "billing").existing, source.created[0]);
  assert.deepEqual(blueprintTableStatus(source, 0, "billing", [source.created[0]]).existing, source.created[0]);
  assert.equal(blueprintTableStatus(source, 0, "another_profile").existing, undefined);
  assert.equal(blueprintTableStatus(source, 0, "billing", []).existing, undefined);
});

test("existing destination tables satisfy blueprint entries without session history", () => {
  const source = { blueprint: blueprint([table("Notes", [])]), filePath: "notes.json", target: "billing", returnTo: "/profile-settings" };
  const existing = { name: "notes", profile: "billing", global: false };
  assert.deepEqual(blueprintTableStatus(source, 0, "billing", [existing]).existing, existing);
  assert.equal(blueprintTableStatus(source, 0, "other", [existing]).existing, undefined);
  assert.equal(blueprintTableStatus(source, 0, "billing", [{ ...existing, global: true }]).existing, undefined);
});

test("shared tables remain available when switching destination profiles", () => {
  const source = { blueprint: blueprint([table("countries", [], { global: true })]), filePath: "notes.json", target: "billing", returnTo: "/profile-settings",
    created: { 0: { name: "countries", profile: "", global: true } } };
  assert.deepEqual(blueprintTableStatus(source, 0, "other").existing, source.created[0]);
  const existing = { name: "countries", profile: "global", global: true };
  assert.deepEqual(blueprintTableStatus(source, 0, "other", [existing]).existing, existing);
});

test("created dependencies are satisfied while remaining tables can still be created", () => {
  const orders = table("orders", [
    { name: "Customer", field_type: "link(customers)" },
    { name: "Country", field_type: "link(global.countries)" },
  ]);
  const source = { blueprint: blueprint([table("customers"), orders]), filePath: "orders.json", target: "billing", returnTo: "/profile-settings",
    created: { 0: { name: "customers", profile: "billing", global: false } } };
  assert.deepEqual(blueprintTableStatus(source, 1, "billing"), { existing: undefined, dependencies: ["global.countries"] });
  assert.deepEqual(blueprintTableStatus(source, 1, "billing", [source.created[0], { name: "countries", profile: "global", global: true }]),
    { existing: undefined, dependencies: [] });
  assert.deepEqual(blueprintTableStatus(source, 1, "other").dependencies, ["customers", "global.countries"]);
});

test("blueprint copy suggestions describe only new scripts with a verified source in the plan", () => {
  const review: BlueprintReview = {
    blueprint: blueprint([table("Vydaj"), table("Skladova_karta", [], { global: true })]),
    copySuggestions: [
      { tableIndex: 0, column: "Cena", linkColumn: "Karta", sourceTableIndex: 1, sourceColumn: "PC", enforcement: "overridable" },
      { tableIndex: 0, column: "Sarza", linkColumn: "Karta", sourceTableIndex: 1, sourceColumn: "Sarza", enforcement: "strict" },
    ],
  };
  const expected = [
    { target: "Vydaj.Cena", link: "Karta", source: "global.Skladova_karta.PC", enforcement: "overridable" },
    { target: "Vydaj.Sarza", link: "Karta", source: "global.Skladova_karta.Sarza", enforcement: "strict" },
  ];
  assert.deepEqual(blueprintCopySuggestions(review), expected);
  assert.deepEqual(blueprintCopySuggestions(review, ["new", "new"]), expected);
  assert.deepEqual(blueprintCopySuggestions(review, ["new", "matches"]), expected);
  assert.deepEqual(blueprintCopySuggestions(review, ["matches", "new"]), []);
  assert.deepEqual(blueprintCopySuggestions(review, ["kept", "new"]), []);
  assert.deepEqual(blueprintCopySuggestions(review, ["new", "kept"]), []);
  assert.deepEqual(blueprintCopySuggestions(review, ["new", "conflict"]), []);
  assert.deepEqual(blueprintCopySuggestions(review, ["new", undefined]), []);
});
