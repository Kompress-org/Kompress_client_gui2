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
  const transfer = table("transfers", [column("1", "source_period_id", "accounting_transfer_source_period"), column("2", "target_book_balance", "accounting_transfer_target_number"),
    column("3", "target_account_segments", "accounting_transfer_target_account")], { accounting_transfer: { columns: ["1", "2", "3"] } });
  const migrated = parseBlueprintDraft(JSON.stringify({ ...blueprint([transfer]), version: 3 }));
  assert.equal(migrated.version, 4);
  assert.equal("accounting_transfer" in migrated.tables[0], false);
  assert.deepEqual(migrated.tables[0].columns.map((entry: any) => entry.field_type), ["bigint", "numeric", "text"]);
  assert.deepEqual(migrated.tables[0].columns_json.map((entry: any) => entry.field_type), ["bigint", "numeric", "text"]);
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
  for (const value of [null, {}, { ...valid, version: 4 }, inconsistent, { ...valid, tables: [null] }, blueprint([table("notes", [], { links: [null] })])]) {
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
    { ...valid, profile: { documents_typst: { templates: [null], enabled_templates: [], invoice_bindings: [] } } },
    { ...valid, profile: { documents_typst: { templates: [], enabled_templates: [null], invoice_bindings: [] } } },
    { ...valid, profile: { documents_text: { templates: [], enabled_templates: [], invoice_bindings: [{ table: "notes", column: "1", source_table: {} }] } } },
    blueprint([table("notes", [], { scripts: [null] })]),
    blueprint([table("notes", [], { validations: [null] })]),
  ]) assert.throws(() => parseBlueprintDraft(JSON.stringify(value)), /blueprint-invalid-draft/);
});


test("version two preserves module settings and nested document contracts", () => {
  const input = { ...blueprint([]), version: 2, modules: ["documents_text"],
    module_tables: [{ module: "documents_text", table: "enabled_document_templates", columns: [], row_display_override: null, validations: [], scripts: [] }],
    profile: { documents_text: { templates: [], enabled_templates: [], invoice_bindings: [] } },
  };
  assert.deepEqual(parseBlueprintDraft(JSON.stringify(input)), { ...input, version: 4 });
  const missing = { ...input } as any;
  delete missing.module_tables;
  assert.throws(() => parseBlueprintDraft(JSON.stringify(missing)), /blueprint-invalid-draft/);
});


test("current blueprints require reports and legacy migrations preserve supplied reports", () => {
  const draft = blueprint([]);
  const report = { id: "report-id", definition: { schema_version: 1, content: { Dataset: { title: "Sales", sql: "SELECT 1" } } } };
  const input = { ...draft, reports: [report] };
  assert.deepEqual(parseBlueprintDraft(JSON.stringify(input)).reports, [report]);
  assert.deepEqual(parseBlueprintDraft(JSON.stringify({ ...input, version: 2 })), input);
  assert.throws(() => parseBlueprintDraft(JSON.stringify({ ...input, reports: undefined })));
});

test("unknown blueprint versions report the version mismatch before validating their contents", () => {
  for (const version of [0, 5, "2"]) {
    assert.throws(() => parseBlueprintDraft(JSON.stringify({ format: "komp-ac-profile-blueprint", version })), {
      message: "blueprint-unsupported-version",
      cause: { version, supported: 4 },
    });
  }
  assert.throws(() => parseBlueprintDraft(JSON.stringify({ format: "other", version: 2 })), /blueprint-invalid-draft/);
});

test("version two adds only missing reports and keeps all original contents", () => {
  const current = blueprint([table("notes", [column("1", "Note")], { scripts: [{ target_column: "1", script: "(+ 1 2)" }] })]);
  const { reports, ...legacy } = { ...current, version: 2 };
  assert.deepEqual(parseBlueprintDraft(JSON.stringify(legacy)), current);
  assert.equal("reports" in legacy, false);
  assert.throws(() => parseBlueprintDraft(JSON.stringify({ ...legacy, reports: null })), /blueprint-invalid-draft/);
});

test("version one moves legacy Typst documents without losing source, bindings or settings", () => {
  const template = { name: "Invoice", input_table_name: "invoices", source_code: "Invoice source", source_sha256: "checksum", compiler_version: "0.13.1" };
  const enabled = { template_name: "Invoice", root_table: "invoices", input_table_name: "invoices" };
  const binding = { template_name: "Invoice", field_path: "amount", table: "invoices", column: "1" };
  const legacy = {
    format: "komp-ac-profile-blueprint", version: 1,
    profile: { accounting_currency: "EUR", enabled_rate_sources: ["ecb"], foreign_currency_sources: [], foreign_currency_defaults: [] },
    tables: [table("invoices", [column("1", "Amount", "MONEY")])],
    templates: [template], enabled_templates: [enabled], invoice_bindings: [binding],
  };
  const migrated = parseBlueprintDraft(JSON.stringify(legacy));
  const { compiler_version, ...unchanged } = template;
  assert.deepEqual(migrated, {
    format: legacy.format, version: 4, tables: legacy.tables,
    profile: { ...legacy.profile, documents_typst: {
      templates: [{ ...unchanged, renderer_version: compiler_version }],
      enabled_templates: [enabled], invoice_bindings: [{ ...binding, source_global: false }],
    } },
    modules: ["accounting", "exchange_rates", "documents_typst"], module_tables: [], reports: [],
  });
  assert.deepEqual(parseBlueprintDraft(JSON.stringify(migrated)), migrated);
  assert.equal(legacy.version, 1);
  assert.equal(legacy.templates[0].compiler_version, "0.13.1");
  assert.throws(() => parseBlueprintDraft(JSON.stringify({ ...legacy, profile: { ...legacy.profile, documents_typst: {} } })), /blueprint-migration-conflict/);
  assert.throws(() => parseBlueprintDraft(JSON.stringify({ ...legacy, templates: [{ ...template, renderer_version: "different" }] })), /blueprint-migration-conflict/);
});

test("version one with module contracts preserves explicit module selection and rejects malformed fields", () => {
  const { module_tables, reports, ...legacy } = { ...blueprint([]), version: 1 };
  assert.deepEqual(parseBlueprintDraft(JSON.stringify(legacy)), blueprint([]));
  for (const invalid of [{ ...legacy, modules: null }, { ...legacy, module_tables: null }, { ...legacy, reports: null }]) {
    assert.throws(() => parseBlueprintDraft(JSON.stringify(invalid)), /blueprint-invalid-draft/);
  }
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

test("legacy document roles migrate without modifying the source blueprint", () => {
  const binding = { template_name: "Invoice", field_path: "total", table: "invoices", column: "17", accounting_role: "debit" };
  const base = blueprint([]);
  const legacy = { ...base, profile: { ...base.profile, documents_typst: { templates: [], enabled_templates: [], invoice_bindings: [binding] } } };
  const source = JSON.stringify(legacy);
  const parsed = parseBlueprintDraft(source);
  const migrated = parsed.profile.documents_typst.invoice_bindings[0];
  assert.equal(migrated.module_role, "accounting:debit");
  assert.equal(migrated.column, "17");
  assert.equal("accounting_role" in migrated, false);
  assert.equal(JSON.stringify(legacy), source);
  assert.deepEqual(parseBlueprintDraft(JSON.stringify(parsed)), parsed);
  assert.throws(() => parseBlueprintDraft(JSON.stringify({ ...legacy, profile: { documents_typst: {
    ...legacy.profile.documents_typst, invoice_bindings: [{ ...binding, module_role: "alternative_books:amount" }],
  } } })), /blueprint-migration-conflict/);
});
