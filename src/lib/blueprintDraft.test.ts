import assert from "node:assert/strict";
import test from "node:test";
import { blueprintTableDependencies, blueprintTableDraft, blueprintTableStatus, parseBlueprintDraft } from "./blueprintDraft.ts";

const meta: Record<string, any> = {
  text: { declarable: true }, money: { declarable: true }, link: { declarable: true },
  phone: { declarable: true, generated_columns: [{ name: "phone_ext", field_type: "phone_extension" }] },
  iban: { declarable: true, generated_columns: [{ name: "iban_bban", field_type: "iban_bban" }] },
  account: { declarable: true, generated_columns: [{ name: "Account currency", field_type: "account_currency" }] },
  accounting: { declarable: true, compound: true, generated_columns: [
    { name: "name", field_type: "text" }, { name: "tax_point_date", field_type: "date" },
    { name: "debit", field_type: "money" }, { name: "credit", field_type: "money" }, { name: "account", field_type: "link(ledger_accounts)" },
  ] },
};
const column = (physical: string, name: string, type = "TEXT", extra = {}) => ({
  physical_name: physical, display_name: name, field_type: type, ...extra,
});
const table = (name: string, columns: any[], extra = {}): any => ({
  name, global: false, columns,
  columns_json: columns.map((entry) => ({ name: entry.display_name, field_type: entry.field_type, required: false, rounding: 0, currency: "", quantity_ledger: false, boolean_ledger: 0 })),
  indexes_json: [], row_display_columns: [], links: [], projections: [], scripts: [], ...extra,
});
const blueprint = (tables: any[]) => ({
  format: "komp-ac-profile-blueprint", version: 4,
  profile: { accounting_currency: "EUR" }, modules: [], module_tables: [], reports: [], tables,
});

test("prefills ordinary form fields using only creation inputs", () => {
  const source = table("invoices", [column("1", "Amount", "MONEY")], {
    columns_json: [{ name: "Amount", field_type: "MONEY", required: true, rounding: 1, currency: "EUR", quantity_ledger: true, arbitrary: "ignored" }],
    indexes_json: ["Amount"], row_display_columns: ["Amount"],
    scripts: [{ target_column: "1", script: "(+ 1 2)" }], validations: [{ data_key: "1", locked: true }],
  });
  const input = blueprint([source]);
  const before = structuredClone(input);
  const draft = blueprintTableDraft(input, 0, meta);
  assert.deepEqual(draft, {
    tableName: "invoices", global: false,
    columns: [{ name: "Amount", field_type: "money", currency: "EUR", required: true, rounded: true, quantity_ledger: true, indexed: true, compound: false, linked_value: null }],
    generatedAliases: {}, generatedIndexes: [], rowDisplayColumns: ["Amount"],
  });
  assert.deepEqual(input, before);
});

test("links and projections are resolved from physical references to public names", () => {
  const source = table("customers", [column("8", "Customer name")], { global: true });
  const target = table("invoices", [column("1", "Customer", "link(customers)"), column("2", "Customer title")], {
    links: [{ physical_column: "1", target_table: "customers", target_global: true }],
    projections: [{ output_physical_column: "2", link_physical_column: "1", source_physical_column: "8" }],
  });
  const draft = blueprintTableDraft(blueprint([source, target]), 1, meta);
  assert.equal(draft.columns[0].field_type, "link(customers)");
  assert.deepEqual(draft.columns[1].linked_value, { link_column: "Customer", source_column: "Customer name" });
  assert.equal(draft.columns[1].field_type, "");
  assert.deepEqual(blueprintTableDependencies(target), ["global.customers"]);
});

test("phone and IBAN companions become generated aliases instead of explicit columns", () => {
  const source = table("contacts", [
    column("1", "Telephone", "PHONE"),
    column("2", "Extension", "phone_extension", { generated_from_physical_column: "1", generated_role: "extension" }),
    column("3", "Bank", "IBAN"),
    column("4", "Bank account", "iban_bban", { generated_from_physical_column: "3", generated_role: "bban" }),
  ], { indexes_json: ["Extension"], row_display_columns: ["Bank account", "Telephone"] });
  const draft = blueprintTableDraft(blueprint([source]), 0, meta);
  assert.deepEqual(draft.columns.map((entry) => entry.field_type), ["phone", "iban"]);
  assert.deepEqual(draft.generatedAliases, { Telephone_ext: "Extension", Bank_bban: "Bank account" });
  assert.deepEqual(draft.generatedIndexes, ["Extension"]);
  assert.deepEqual(draft.rowDisplayColumns, ["Bank account", "Telephone"]);
});

test("accounting metadata becomes one compound form row and generated aliases", () => {
  const source = table("journal", [
    column("1", "Title"), column("2", "Tax date", "DATE"),
    column("3", "Debit EUR", "MONEY"), column("4", "Credit EUR", "MONEY"), column("account_id", "Account", "link(ledger_accounts)"),
  ], {
    accounting: { name: "1", tax_point_date: "2", debit: "3", credit: "4", account: "account_id" },
    links: [{ physical_column: "account_id", target_table: "ledger_accounts", target_global: false }],
    indexes_json: ["Debit EUR", "Account"], row_display_columns: ["Title"],
  });
  for (const definition of source.columns_json.filter((entry: any) => entry.field_type === "MONEY")) {
    definition.currency = "EUR";
    definition.rounding = 1;
  }
  const draft = blueprintTableDraft(blueprint([source]), 0, meta);
  assert.equal(draft.columns.length, 1);
  assert.equal(draft.columns[0].field_type, "accounting");
  assert.equal(draft.columns[0].currency, "EUR");
  assert.equal(draft.columns[0].rounded, true);
  assert.equal(draft.columns[0].compound, true);
  assert.deepEqual(draft.generatedAliases, { name: "Title", tax_point_date: "Tax date", debit: "Debit EUR", credit: "Credit EUR", account: "Account" });
  assert.deepEqual(draft.generatedIndexes, ["Debit EUR"]);
  assert.deepEqual(blueprintTableDependencies(source), []);
});

test("ACCOUNT currency and transfer columns are generated by the normal creation flow", () => {
  const account = table("accounts", [column("1", "Number", "ACCOUNT"), column("2", "Currency", "account_currency")]);
  const accountDraft = blueprintTableDraft(blueprint([account]), 0, meta);
  assert.equal(accountDraft.columns.length, 1);
  assert.deepEqual(accountDraft.generatedAliases, { "Account currency": "Currency" });
  account.indexes_json = ["Currency"];
  assert.deepEqual(blueprintTableDraft(blueprint([account]), 0, meta).generatedIndexes, ["Currency"]);
  const transfer = table("transfers", [column("1", "source_period_id", "accounting_transfer_source_period")], { accounting_transfer: { columns: ["1"] } });
  assert.throws(() => parseBlueprintDraft(JSON.stringify(blueprint([transfer]))), /blueprint-invalid-draft/);
});

test("unsupported types and unresolved generated fields are reported instead of silently dropped", () => {
  for (const source of [
    table("unknown", [column("1", "Old type", "removed_type")]),
    table("orphan", [column("1", "Extension", "phone_extension", { generated_from_physical_column: "missing" })]),
    table("missing_display", [column("1", "Name")], { row_display_columns: ["Removed column"] }),
  ]) {
    assert.throws(() => blueprintTableDraft(blueprint([source]), 0, meta), /blueprint-draft-unsupported/);
  }
  const phone = table("contacts", [column("1", "Telephone", "PHONE"), column("2", "Extension", "phone_extension", { generated_from_physical_column: "1" })]);
  assert.throws(() => blueprintTableDraft(blueprint([phone]), 0, { phone: { declarable: true } }), /blueprint-draft-unsupported/);
  phone.columns.push(column("3", "Second extension", "phone_extension", { generated_from_physical_column: "1" }));
  assert.throws(() => blueprintTableDraft(blueprint([phone]), 0, meta), /blueprint-draft-unsupported/);
});

test("parsing rejects unsupported versions, malformed references and inconsistent metadata", () => {
  const valid = blueprint([table("notes", [column("1", "Note")])]);
  assert.deepEqual(parseBlueprintDraft(JSON.stringify(valid)), valid);
  const inconsistent = structuredClone(valid);
  inconsistent.tables[0].columns_json[0].name = "Other";
  for (const value of [null, {}, inconsistent, { ...valid, tables: [null] }, blueprint([table("notes", [], { links: [null] })])]) {
    assert.throws(() => parseBlueprintDraft(JSON.stringify(value)));
  }
});

test("a table created from a blueprint is complete on return, including an adjusted name", () => {
  const source = { blueprint: blueprint([table("notes", [])]), target: "billing", returnTo: "/profile-settings",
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
    { physical_column: "1", target_table: "customers", target_global: false },
    { physical_column: "2", target_table: "countries", target_global: true },
  ] });
  const source = { blueprint: blueprint([table("customers", []), orders]), target: "billing", returnTo: "/profile-settings",
    created: { 0: { name: "customers", profile: "billing", global: false } } };
  assert.deepEqual(blueprintTableStatus(source, 1, "billing"), { existing: undefined, dependencies: ["global.countries"] });
  assert.deepEqual(blueprintTableStatus(source, 1, "billing", [source.created[0], { name: "countries", profile: "global", global: true }]),
    { existing: undefined, dependencies: [] });
  assert.deepEqual(blueprintTableStatus(source, 1, "other").dependencies, ["customers", "global.countries"]);
});

test("malformed additional blueprint contents are rejected before preview", () => {
  const valid = blueprint([table("notes", [column("1", "Note")])]);
  for (const value of [
    ...["templates", "enabled_templates", "invoice_bindings"].map((field) => ({ ...valid, [field]: [] })),
    { ...valid, profile: { documents_typst: { templates: [null], enabled_templates: [], invoice_bindings: [] } } },
    { ...valid, profile: { documents_typst: { templates: [], enabled_templates: [null], invoice_bindings: [] } } },
    { ...valid, profile: { documents_text: { templates: [], enabled_templates: [], invoice_bindings: [{ table: "notes", column: "1", source_table: {} }] } } },
    blueprint([table("notes", [], { scripts: [null] })]),
    blueprint([table("notes", [], { validations: [null] })]),
  ]) assert.throws(() => parseBlueprintDraft(JSON.stringify(value)), /blueprint-invalid-draft/);
});


test("current blueprints require reports", () => {
  const draft = blueprint([]);
  const report = { id: "report-id", definition: { schema_version: 1, content: { Dataset: { title: "Sales", sql: "SELECT 1" } } } };
  const input = { ...draft, reports: [report] };
  assert.deepEqual(parseBlueprintDraft(JSON.stringify(input)).reports, [report]);
  assert.throws(() => parseBlueprintDraft(JSON.stringify({ ...input, reports: undefined })));
});

test("unsupported blueprint versions report the version mismatch before validating their contents", () => {
  for (const version of [0, 1, 2, 3, 5, "2"]) {
    assert.throws(() => parseBlueprintDraft(JSON.stringify({ format: "komp-ac-profile-blueprint", version })), {
      message: "blueprint-unsupported-version",
      cause: { version, supported: 4 },
    });
  }
  assert.throws(() => parseBlueprintDraft(JSON.stringify({ format: "other", version: 2 })), /blueprint-invalid-draft/);
});

test("pricing blueprint setup survives client parsing with mapped aliases and policy choices intact", () => {
  const pricing = { version: 1, sources: [{ key: 1, name: "Retail", entries: { name: "prices", global: false },
    assignments: null, columns: { price_column_id: { table: { name: "prices", global: false }, alias: "Renamed price" } } }],
    policies: [{ key: 1, name: "Negotiable", policy: { selection: "customer_then_quantity", missing: "allow_manual",
      manual: "allowed", require_manual_reason: true, rounding: "half_up" } }],
    lists: [{ key: 1, name: "Retail", source: 1, valid_from: null, valid_until: null }], bindings: [] };
  const input = { ...blueprint([]), modules: ["pricing"], profile: { pricing } };
  const parsed = parseBlueprintDraft(JSON.stringify(input));
  assert.deepEqual(parsed, input);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed)).profile.pricing, pricing);
});

test("current document roles reject obsolete and unqualified names", () => {
  const base = blueprint([]);
  const current = { ...base, profile: { ...base.profile, documents_typst: {
    templates: [], enabled_templates: [], invoice_bindings: [{ template_name: "Invoice", field_path: "total", table: "invoices", column: "17", module_role: "accounting:debit" }],
  } } };
  assert.deepEqual(parseBlueprintDraft(JSON.stringify(current)), current);
  for (const role of ["debit", "alternative_books:amount", "accounting:unknown"]) {
    const invalid = structuredClone(current);
    invalid.profile.documents_typst.invoice_bindings[0].module_role = role;
    assert.throws(() => parseBlueprintDraft(JSON.stringify(invalid)), /blueprint-invalid-draft/);
  }
  const obsolete = structuredClone(current);
  delete obsolete.profile.documents_typst.invoice_bindings[0].module_role;
  obsolete.profile.documents_typst.invoice_bindings[0].accounting_role = "debit";
  assert.throws(() => parseBlueprintDraft(JSON.stringify(obsolete)), { message: "blueprint-obsolete-field", cause: "invoice_bindings.accounting_role" });
});

test("sourced blueprints round trip snapshots, aliases and physical references without changing version", () => {
  const prices = table("prices", [column("7", "Supplier cost", "NUMERIC")]);
  const orders = table("orders", [
    column("1", "Price", "NUMERIC"),
    column("2", "Origin", "value_source", { generated_from_physical_column: "1", generated_role: "value_source", option_aliases: [{ canonical_value: "prices", display_alias: "Supplier prices" }] }),
    column("3", "Supplier row", "link(prices)", { generated_from_physical_column: "1", generated_role: "value_link", hidden_from_forms: true }),
  ], { links: [{ physical_column: "3", target_global: false, target_table: "prices" }], value_sources: [
    { output: "1", selector: "2", position: 0, option: "prices", source: { Table: { global: false, table: "prices", column: "7", link: "3" } } },
    { output: "1", selector: "2", position: 1, option: "manual", source: "Manual" },
  ], row_display_columns: ["Origin", "Price"] });
  const input = blueprint([prices, orders]);
  const json = JSON.stringify(input);
  const parsed = parseBlueprintDraft(json);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed)), input);
  const draft = blueprintTableDraft(parsed, 1, { ...meta, numeric: { declarable: true } });
  assert.equal(draft.columns.length, 1);
  assert.deepEqual(draft.columns[0].sourced_value, { sources: [
    { source: { Table: { table: "prices", column: "Supplier cost" } } }, { source: { Manual: {} } },
  ] });
  assert.deepEqual(draft.generatedAliases, { "Price source": "Origin", "Price from prices": "Supplier row" });
  assert.deepEqual(draft.rowDisplayColumns, ["Origin", "Price"]);
  assert.deepEqual(draft.sourceOptionAliases, { Price: [
    { source: { Table: { table: "prices", column: "Supplier cost" } }, alias: "Supplier prices" }, { source: { Manual: {} }, alias: "manual" },
  ] });
  assert.equal(JSON.stringify(parsed), json);
});

test("legacy blueprints without value_sources keep their exact contents and creation draft", () => {
  const input = blueprint([table("notes", [column("1", "Note")])]);
  const parsed = parseBlueprintDraft(JSON.stringify(input));
  assert.deepEqual(parsed, input);
  assert.equal(Object.hasOwn(parsed.tables[0], "value_sources"), false);
  const draft = blueprintTableDraft(parsed, 0, meta);
  assert.equal(Object.hasOwn(draft.columns[0], "sourced_value"), false);
});

test("invalid portable sources are rejected instead of silently dropped", () => {
  for (const value_sources of [null, {}, [{ output: "1", selector: "2", position: 0, option: "prices", source: { Table: { table: "prices" } } }]]) {
    assert.throws(() => parseBlueprintDraft(JSON.stringify(blueprint([table("orders", [column("1", "Price")], { value_sources })]))));
  }
});
