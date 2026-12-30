import assert from "node:assert/strict";
import test from "node:test";
import { blueprintContents, blueprintContentRows, blueprintValidationRules } from "./blueprintContents.ts";

const table = (name: string, extra = {}): any => ({ name, columns: [{ name: "Value", field_type: "text" }], ...extra });

test("validation changes display explicit false, zero, empty and null overrides", () => {
  const changes = { required: false, limits: { min: 0, max: 0 }, allowed_values: null, external_validation_enabled: false, mask: null };
  assert.deepEqual(blueprintValidationRules(changes), changes);
  assert.deepEqual(blueprintValidationRules(undefined), {});
});

test("scripts and validation changes use declared display names without rewriting input", () => {
  const source = table("invoices", { scripts: [{ column: "Total EUR", script: '(+ 1 2)\n; example', description: "Total" }],
    validations: [{ column: "Total EUR", locked: false, changes: { required: false } }] });
  const input = { tables: [source] };
  const before = structuredClone(input);
  const result = blueprintContents(input);
  assert.deepEqual(result.scripts, [{ table: "invoices", column: "Total EUR", definition: source.scripts[0] }]);
  assert.deepEqual(result.validations, [{ table: "invoices", column: "Total EUR", definition: source.validations[0] }]);
  assert.deepEqual(input, before);
});

test("linked values and families render declared names and scope", () => {
  const invoices = table("invoices", { root_table: "orders", columns: [
    { name: "Customer", field_type: "link(global.customers)" },
    { name: "Customer label", linked_value: { link_column: "Customer", source_column: "Legal name" } },
  ] });
  const result = blueprintContents({ tables: [invoices] }, [invoices]);
  assert.deepEqual(result.links, [{ from: "invoices.Customer", to: "global.customers" }]);
  assert.deepEqual(result.linkedValues, [{ from: "invoices.Customer label", through: "invoices.Customer", to: "global.customers.Legal name" }]);
  assert.deepEqual(result.families, [{ from: "invoices", to: "orders" }]);
});

test("invoice bindings retain their declared fields and selected mappings", () => {
  const binding = { template_name: "Invoice", field_path: "customer.name", table: "invoices", column: "1", source_table: "customers", source_column: "2" };
  const input = { tables: [table("invoices")], profile: { documents: { invoice_bindings: [binding] } } };
  assert.deepEqual(blueprintContents(input).bindings, [binding]);
  assert.deepEqual(blueprintContents(input, [], []).bindings, []);
});

test("omitted optional arrays produce empty contents and plain table counts", () => {
  assert.deepEqual(blueprintContents({ tables: [] }), { scripts: [], validations: [], links: [], linkedValues: [], families: [], bindings: [] });
  const rows = blueprintContentRows({ tables: [table("notes")] });
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].counts, { definition: 1, scripts: 0, validations: 0, relationships: 0, templates: 0 });
});

test("module customizations have separate rows using physical column ids", () => {
  const customization = { module: "accounting", table: "journal_lines", columns: { debit: { alias: "Amount" } },
    row_display_columns: ["debit"], scripts: [{ column: "debit", script: "1" }], validations: [{ column: "debit", locked: false }] };
  const input = { tables: [], module_tables: [customization] };
  const rows = blueprintContentRows(input);
  assert.equal(rows[0].kind, "module_table");
  assert.equal(rows[0].tableIndex, undefined);
  assert.deepEqual(rows[0].counts, { definition: 2, scripts: 1, validations: 1, relationships: 0, templates: 0 });
  const contents = blueprintContents(input, [customization]);
  assert.equal(contents.scripts[0].column, "debit");
  assert.equal(contents.validations[0].table, "accounting · journal_lines");
  assert.deepEqual(contents.links, []);
});

test("templates group by owning table and exact version; unattached templates remain visible", () => {
  const used = { name: "Invoice", source_sha256: "used" };
  const unattached = { name: "Invoice", source_sha256: "unattached" };
  const enabled = { template_name: "Invoice", template_source_sha256: "used", root_table: "invoices" };
  const binding = { template_name: "Invoice", template_source_sha256: "used", table: "invoices", column: "1" };
  const rows = blueprintContentRows({ tables: [table("invoices", { global: true }), table("invoices")],
    profile: { documents: { templates: [used, unattached], enabled_templates: [enabled], invoice_bindings: [binding] } } });
  assert.equal(rows[0].counts.templates, 0);
  assert.equal(rows[1].counts.templates, 3);
  assert.deepEqual(rows[1].templates, [used]);
  assert.deepEqual(rows.find((row) => row.kind === "templates")?.templates, [unattached]);
});

test("both document formats share the mapped root regardless of their suggested table name", () => {
  const templates = [
    { name: "Original", format: "typst", input_table_name: "invoices", source_sha256: "a" },
    { name: "Alternative", format: "plain_text", input_table_name: "orders", source_sha256: "b" },
  ];
  const enabled_templates = templates.map((template) => ({
    template_name: template.name, template_source_sha256: template.source_sha256, root_table: "sales",
  }));
  const rows = blueprintContentRows({ tables: [table("sales"), table("orders")], profile: { documents: { templates, enabled_templates } } });
  assert.deepEqual(rows[0].templates, templates);
  assert.deepEqual(rows[1].templates, []);
});

test("profile settings and reports remain visible", () => {
  const report = { id: "sales", definition: { content: { Dashboard: { title: "Sales" } } } };
  const rows = blueprintContentRows({ tables: [], profile: { is_active: false }, reports: [report] });
  assert.equal(rows[0].kind, "profile");
  assert.equal(rows[1].report, report);
});


test("an empty module row display override remains reviewable", () => {
  const rows = blueprintContentRows({ tables: [], module_tables: [{ module: "accounting", table: "journal_lines", row_display_columns: [] }] });
  assert.equal(rows[0].counts.definition, 1);
});
