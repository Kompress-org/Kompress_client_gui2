import assert from "node:assert/strict";
import test from "node:test";
import { blueprintColumnLabel, blueprintContents, blueprintContentRows, blueprintValidationRules } from "./blueprintContents.ts";

test("validation review hides empty defaults while preserving meaningful limits and rules", () => {
  assert.deepEqual(blueprintValidationRules({ data_key: "1", required: false, locked: false, limits: null,
    allowed_values: null, external_validation_enabled: false, mask: null, pattern: null }), {});
  assert.deepEqual(blueprintValidationRules({ limits: { min: 0, max: 0, count_mode: 1 }, allowed_values: { values: [] } }), {});
  const config = { required: true, limits: { min: 0, max: 20, warn_at: 0, count_mode: 2 },
    allowed_values: { values: ["A"], allow_empty: false, case_insensitive: true }, custom_rule: false };
  const original = structuredClone(config);
  assert.deepEqual(blueprintValidationRules(config), { ...config, limits: { max: 20, warn_at: 0, count_mode: 2 } });
  assert.deepEqual(config, original);
});

const table = (name: string, global: boolean, displayName: string) => ({
  name, global, columns: [{ physical_name: "1", display_name: displayName }],
  links: [] as any[], projections: [] as any[], scripts: [] as any[], validations: [] as any[],
});

test("scripts and validation configurations remain complete and resolve their owning column", () => {
  const invoices = table("invoices", false, "Total EUR");
  invoices.scripts.push({ target_column: "1", target_column_type: "MONEY", script: '(+ 1 2)\n; <example>', description: "Total calculation" });
  invoices.validations.push({ data_key: "1", locked: true, config: { limits: { min: 2, max: 20 }, arbitrary: { values: ["a", "b"] } } });
  const input = { tables: [invoices], invoice_bindings: [] };
  const before = structuredClone(input);
  const result = blueprintContents(input);
  assert.deepEqual(result.scripts, [{ table: "invoices", column: "Total EUR", definition: invoices.scripts[0] }]);
  assert.deepEqual(result.validations, [{ table: "invoices", column: "Total EUR", definition: invoices.validations[0] }]);
  assert.deepEqual(input, before);
});

test("projections resolve shared sources without confusing a same-named local table", () => {
  const shared = table("customers", true, "Shared customer name");
  const local = table("customers", false, "Local customer name");
  const invoices = table("invoices", false, "Customer");
  invoices.columns.push({ physical_name: "2", display_name: "Customer label" });
  invoices.links.push({ physical_column: "1", target_table: "CUSTOMERS", target_global: true });
  invoices.projections.push({ output_physical_column: "2", link_physical_column: "1", source_physical_column: "1" });
  const result = blueprintContents({ tables: [local, shared, invoices] });
  assert.deepEqual(result.links, [{ from: "invoices.Customer", to: "global.CUSTOMERS" }]);
  assert.deepEqual(result.projections, [{ from: "invoices.Customer label", through: "invoices.Customer", to: "global.customers.Shared customer name" }]);
});

test("invoice mappings retain all fields and resolve local target and source aliases", () => {
  const shared = table("customers", true, "Wrong scope");
  const local = table("customers", false, "Legal name");
  const invoices = table("invoices", false, "Customer name");
  const binding = { template_name: "Invoice", template_source_sha256: "version", field_path: "customer.name", ordinal: 3,
    table: "invoices", column: "1", source_table: "customers", source_column: "1", module_role: null };
  const result = blueprintContents({ tables: [shared, local, invoices], profile: { documents_typst: { invoice_bindings: [binding] } } });
  assert.deepEqual(result.bindings, [{ ...binding, column: "Customer name", source_column: "Legal name" }]);
  assert.equal(binding.column, "1");
});

test("expanded invoice details only include selected mappings and resolve shared source columns", () => {
  const shared = table("customers", true, "Shared customer");
  const local = table("customers", false, "Local customer");
  const invoices = table("invoices", false, "Customer");
  const selected = { template_name: "Invoice", table: "invoices", column: "1", source_table: "customers", source_column: "1", source_global: true };
  const other = { template_name: "Other", table: "customers", column: "1" };
  const input = { tables: [shared, local, invoices], profile: { documents_typst: { invoice_bindings: [selected, other] } } };
  assert.deepEqual(blueprintContents(input, [invoices], [selected]).bindings, [{ ...selected, column: "Customer", source_column: "Shared customer" }]);
  assert.deepEqual(blueprintContents(input, [invoices], []).bindings, []);
  assert.equal(blueprintContents(input).bindings.length, 2);
});

test("families preserve scope and unresolved references stay visible", () => {
  const child = { ...table("lines", true, "Line"), root_table: "invoice" };
  assert.deepEqual(blueprintContents({ tables: [child] }).families, [{ from: "global.lines", to: "global.invoice" }]);
  assert.equal(blueprintColumnLabel(child, "missing_column"), "missing_column");
  assert.equal(blueprintColumnLabel(undefined, "1"), "1");
  assert.deepEqual(blueprintContents({ tables: [] }), { scripts: [], validations: [], links: [], projections: [], valueSources: [], families: [], bindings: [] });
});

test("plain tables have no empty script, validation, relationship or invoice disclosures", () => {
  const input = { tables: [table("notes", false, "Note")], profile: {}, templates: [], enabled_templates: [], invoice_bindings: [] };
  const rows = blueprintContentRows(input);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].counts, { definition: 1, scripts: 0, validations: 0, relationships: 0, templates: 0 });
});

test("script and validation disclosures belong only to their owning table", () => {
  const first = table("first", false, "First value");
  const second = table("second", false, "Second value");
  first.scripts.push({ target_column: "1", script: "(+ 1 2)" });
  second.validations.push({ data_key: "1", config: { required: true } });
  const input = { tables: [first, second] };
  const rows = blueprintContentRows(input);
  assert.deepEqual(rows.map((row) => [row.counts.scripts, row.counts.validations]), [[1, 0], [0, 1]]);
  assert.equal(blueprintContents(input, [first]).scripts[0].column, "First value");
  assert.deepEqual(blueprintContents(input, [first]).validations, []);
  assert.equal(blueprintContents(input, [second]).validations[0].column, "Second value");
  assert.deepEqual(blueprintContents(input, [second]).scripts, []);
});

test("table-scoped projection expansion still resolves columns in other tables", () => {
  const source = table("source", true, "Readable source");
  const target = table("target", false, "Output");
  target.links.push({ physical_column: "2", target_table: "source", target_global: true });
  target.projections.push({ output_physical_column: "1", link_physical_column: "2", source_physical_column: "1" });
  const contents = blueprintContents({ tables: [source, target] }, [target]);
  assert.equal(contents.projections[0].to, "global.source.Readable source");
});

test("invoice settings are grouped by table and exact template version; unattached content stays accessible", () => {
  const global = table("invoices", true, "Global value");
  const local = table("invoices", false, "Local value");
  const used = { name: "Invoice", source_sha256: "used" };
  const unattached = { name: "Invoice", source_sha256: "unattached" };
  const enabled = { template_name: "Invoice", template_source_sha256: "used", root_table: "invoices" };
  const binding = { template_name: "Invoice", template_source_sha256: "used", table: "invoices", column: "1" };
  const input = { tables: [global, local], profile: { documents_typst: { templates: [used, unattached], enabled_templates: [enabled], invoice_bindings: [binding] } } };
  const rows = blueprintContentRows(input);
  assert.equal(rows[0].counts.templates, 0);
  assert.equal(rows[1].counts.templates, 3);
  assert.deepEqual(rows[1].templates, [used]);
  assert.deepEqual(rows[1].enabled, [enabled]);
  assert.deepEqual(rows[1].bindings, [binding]);
  assert.equal(rows[3].kind, "templates");
  assert.deepEqual(rows[3].templates, [unattached]);
});

test("profile and unattached settings add no row when empty", () => {
  assert.deepEqual(blueprintContentRows({ tables: [], profile: { description: null, enabled_rate_sources: [] } }), []);
  const rows = blueprintContentRows({ tables: [], profile: { is_active: false } });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, "profile");
  assert.deepEqual(rows[0].counts, { definition: 1, scripts: 0, validations: 0, relationships: 0, templates: 0 });
});


test("report drafts are visible as individual blueprint definitions", () => {
  const report = { id: "report-id", definition: { schema_version: 1, content: { Dashboard: { title: "Monthly totals" } } } };
  const rows = blueprintContentRows({ tables: [], reports: [report] });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, "report");
  assert.equal(rows[0].report, report);
  assert.equal(rows[0].counts.definition, 1);
});

test("sourced relationships display public selector and option aliases and source columns", () => {
  const prices = table("prices", false, "Supplier cost");
  const orders: any = table("orders", false, "Price");
  orders.columns.push({ physical_name: "2", display_name: "Origin", option_aliases: [{ canonical_value: "prices", display_alias: "Supplier prices" }] });
  orders.value_sources = [
    { output: "1", selector: "2", position: 0, option: "prices", source: { Table: { global: false, table: "prices", column: "1", link: "3" } } },
    { output: "1", selector: "2", position: 1, option: "manual", source: "Manual" },
  ];
  const input = { tables: [prices, orders] };
  assert.deepEqual(blueprintContents(input).valueSources, [
    { from: "orders.Price", selector: "Origin", option: "Supplier prices", to: "prices.Supplier cost" },
    { from: "orders.Price", selector: "Origin", option: "manual", to: null },
  ]);
  assert.equal(blueprintContentRows(input)[1].counts.relationships, 2);
});
