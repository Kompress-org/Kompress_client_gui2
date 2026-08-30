import assert from "node:assert/strict";
import test from "node:test";
import {
  effectiveTableSetup,
  isCarryEligibleColumn,
  resolveProfileAlias,
} from "./effectiveTableSetup.ts";

function setup(overrides: Record<string, unknown> = {}) {
  return effectiveTableSetup({
    tableName: "invoices",
    selectedProfile: "branch",
    structure: { columns: [] },
    profileDetails: { tables: [{ name: "invoices", columns: [] }] },
    navigation: { global: "id", table_override: null, effective: "id" },
    carryRules: {},
    ...overrides,
  });
}

test("keeps physical order and display precedence while conservatively marking server-owned columns read-only", () => {
  const result = setup({
    structure: { columns: [
      { name: "total", data_type: "NUMERIC", is_nullable: false, read_only: false, generated: false, quantity_ledger: false, generated_from: "physical.source" },
      { name: "id", data_type: "BIGINT" },
    ] },
    profileDetails: { tables: [{
      name: "invoices",
      columns: [
        { name: "id", field_type: "integer", required: true },
        { name: "total", field_type: "money", required: true, quantity_ledger: true },
        { name: "memo", field_type: "text", required: false },
      ],
      column_behaviors: {
        total: { read_only: true, generated: true, generated_from: "behavior.source" },
      },
    }] },
  });

  assert.deepEqual(result.columns.map((column) => column.name), ["total", "id", "memo"]);
  assert.deepEqual(result.columns[0], {
    name: "total",
    logicalType: "money",
    physicalType: "NUMERIC",
    required: true,
    nullable: false,
    readOnly: true,
    generated: true,
    generatedFrom: "physical.source",
    quantityLedger: true,
    currency: undefined,
    linkTarget: undefined,
    carryRule: undefined,
  });
  assert.equal(result.columns[2].nullable, undefined);
  assert.equal(result.columns[2].required, false);
});

test("reports global ownership from metadata without substituting the selected profile", () => {
  const owned = setup({
    profileDetails: { tables: [{
      name: "invoices",
      columns: [],
      table_kind: "system",
      global: true,
      profile_name: "head-office",
    }] },
  });
  assert.equal(owned.global, true);
  assert.equal(owned.ownerProfile, "head-office");
  assert.equal(owned.selectedProfile, "branch");
  assert.notEqual(owned.ownerProfile, owned.selectedProfile);

  const missingOwner = setup({
    profileDetails: { tables: [{ name: "invoices", columns: [], global: true }] },
  });
  assert.equal(missingOwner.ownerProfile, undefined);
});

test("normalizes form visibility and excludes hidden columns from carry settings", () => {
  const result = setup({
    structure: { columns: [{ name: "obsolete", data_type: "TEXT", read_only: false }] },
    profileDetails: { tables: [{
      name: "invoices",
      columns: [{ name: "obsolete", field_type: "text" }],
      column_behaviors: { obsolete: { read_only: false, hidden_from_forms: true } },
    }] },
  });

  assert.equal(result.columns[0].hiddenFromForms, true);
  assert.equal(isCarryEligibleColumn(result.columns[0]), false);
});

test("resolves profile aliases without choosing between conflicting owners", () => {
  assert.deepEqual(resolveProfileAlias({ profile_name: "", profileName: "__global" }, "branch"), {
    profile: "__global",
    conflict: false,
    malformed: false,
    values: ["__global"],
  });
  assert.deepEqual(resolveProfileAlias({ profile_name: "north", profileName: "south" }, "branch"), {
    profile: "branch",
    conflict: true,
    malformed: false,
    values: ["north", "south"],
  });
  assert.deepEqual(resolveProfileAlias({ profile_name: 42, profileName: "__global" }, "branch"), {
    profile: "__global",
    conflict: false,
    malformed: true,
    values: ["__global"],
  });

  const conflictingDetails = setup({
    profileDetails: { tables: [{
      name: "invoices",
      columns: [],
      profile_name: "north",
      profileName: "south",
    }] },
  });
  assert.equal(conflictingDetails.sources.profileDetails, "malformed");
  assert.equal(conflictingDetails.ownerProfile, undefined);
});

test("any authoritative server-owned signal forces read-only despite conflicting false flags", () => {
  const result = setup({
    structure: { columns: [
      { name: "generated", read_only: false, generated: false },
      { name: "ledger", read_only: false, quantity_ledger: false },
      { name: "projection", read_only: false, generated_from: "" },
      { name: "logical_read_only", read_only: false },
      { name: "editable", read_only: false, generated: false, quantity_ledger: false, generated_from: "  " },
    ] },
    profileDetails: { tables: [{
      name: "invoices",
      columns: [
        { name: "generated", generated: true },
        { name: "ledger", quantity_ledger: true },
        { name: "projection", generated_from: "orders.total" },
        { name: "logical_read_only", read_only: true },
        { name: "editable", read_only: false },
      ],
      column_behaviors: {
        generated: { generated: false, read_only: false },
        ledger: { quantity_ledger: false, read_only: false },
        projection: { generated_from: "", read_only: false },
      },
    }] },
  });

  assert.deepEqual(result.columns.map((column) => column.readOnly), [true, true, true, true, false]);
  assert.equal(result.columns[0].generated, true);
  assert.equal(result.columns[1].quantityLedger, true);
  assert.equal(result.columns[2].generated, true);
  assert.equal(result.columns[2].generatedFrom, "orders.total");
});

test("positive camelCase aliases win while contradictory aliases mark their source malformed", () => {
  const result = setup({
    structure: { columns: [
      {
        name: "mixed",
        read_only: false,
        readOnly: true,
        quantity_ledger: false,
        quantityLedger: true,
        generated_from: "",
        generatedFrom: "orders.total",
        data_type: "",
        dataType: "NUMERIC",
      },
    ] },
    profileDetails: { tables: [{
      name: "invoices",
      profile_name: "",
      profileName: "__global",
      columns: [{ name: "mixed", field_type: "", fieldType: "decimal" }],
    }] },
  });

  assert.equal(result.sources.structure, "malformed");
  assert.equal(result.sources.profileDetails, "available");
  assert.equal(result.ownerProfile, "__global");
  assert.deepEqual(result.columns[0], {
    name: "mixed",
    logicalType: "decimal",
    physicalType: "NUMERIC",
    required: undefined,
    nullable: undefined,
    readOnly: true,
    generated: true,
    generatedFrom: "orders.total",
    quantityLedger: true,
    currency: undefined,
    linkTarget: undefined,
    carryRule: undefined,
  });
  assert.equal(isCarryEligibleColumn(result.columns[0]), false);
});

test("merges behavior-map aliases conservatively and only permits proven editable carry fields", () => {
  const result = setup({
    structure: { columns: [
      { name: "ordinary", read_only: false },
      { name: "mixed", read_only: false },
      { name: "unknown" },
      { name: "physical_ledger", read_only: false, quantityLedger: true },
    ] },
    profileDetails: { tables: [{
      name: "invoices",
      columns: [],
      column_behaviors: { mixed: { read_only: false, generated_from: "" } },
      columnBehaviors: { mixed: { readOnly: true, generatedFrom: "orders.total" } },
    }] },
  });

  assert.equal(result.sources.profileDetails, "malformed");
  assert.equal(result.columns.find((column) => column.name === "mixed")?.readOnly, true);
  assert.equal(result.columns.find((column) => column.name === "mixed")?.generatedFrom, "orders.total");
  assert.equal(result.columns.find((column) => column.name === "physical_ledger")?.readOnly, true);
  assert.deepEqual(result.columns.map((column) => isCarryEligibleColumn(column)), [true, false, false, false]);
});

test("normalizes row display columns and explains inherited navigation", () => {
  const result = setup({
    profileDetails: { tables: [{ name: "invoices", columns: [], rowDisplayColumns: ["number", "customer"] }] },
    navigation: { global: "position", table_override: null, effective: "position" },
  });
  assert.deepEqual(result.rowDisplayColumns, ["number", "customer"]);
  assert.deepEqual(result.navigation, {
    state: "available",
    globalMode: "position",
    tableOverride: null,
    effectiveMode: "position",
    source: "global default",
  });

  assert.deepEqual(setup({
    navigation: { global: "position", table_override: "id", effective: "id" },
  }).navigation, {
    state: "available",
    globalMode: "position",
    tableOverride: "id",
    effectiveMode: "id",
    source: "table override",
  });
});

test("prefers valid row-display aliases and only rejects conflicting valid lists", () => {
  const validBesideInvalid = setup({
    profileDetails: { tables: [{
      name: "invoices",
      columns: [],
      row_display_columns: "invalid",
      rowDisplayColumns: ["number", "customer"],
    }] },
  });
  assert.deepEqual(validBesideInvalid.rowDisplayColumns, ["number", "customer"]);
  assert.equal(validBesideInvalid.sources.profileDetails, "available");

  const positiveBesideEmpty = setup({
    profileDetails: { tables: [{
      name: "invoices",
      columns: [],
      row_display_columns: [],
      rowDisplayColumns: ["number"],
    }] },
  });
  assert.deepEqual(positiveBesideEmpty.rowDisplayColumns, ["number"]);
  assert.equal(positiveBesideEmpty.sources.profileDetails, "available");

  const conflicting = setup({
    profileDetails: { tables: [{
      name: "invoices",
      columns: [],
      row_display_columns: ["number"],
      rowDisplayColumns: ["customer"],
    }] },
  });
  assert.deepEqual(conflicting.rowDisplayColumns, ["number"]);
  assert.equal(conflicting.sources.profileDetails, "malformed");

  const noValidAlias = setup({
    profileDetails: { tables: [{
      name: "invoices",
      columns: [],
      row_display_columns: null,
      rowDisplayColumns: "invalid",
    }] },
  });
  assert.equal(noValidAlias.rowDisplayColumns, undefined);
  assert.equal(noValidAlias.sources.profileDetails, "malformed");
});

test("keeps only configured valid device-local carry rules", () => {
  const result = setup({
    structure: { columns: [{ name: "number" }, { name: "date" }, { name: "memo" }] },
    carryRules: { number: "+1", date: "today", memo: "unset", bad: "surprise", count: 3 },
  });
  assert.equal(result.columns[0].carryRule, "+1");
  assert.equal(result.columns[1].carryRule, "today");
  assert.equal(result.columns[2].carryRule, undefined);
  assert.equal(result.sources.carryRules, "malformed");

  assert.equal(setup({ carryRules: { memo: "unset" } }).sources.carryRules, "none");
  assert.equal(setup({ carryRules: null }).sources.carryRules, "malformed");
});

test("normalizes LINK, generated, ledger, and currency metadata without inventing absent values", () => {
  const result = setup({
    structure: { columns: [
      { name: "customer", data_type: "BIGINT", generated: true, read_only: true, generated_from: "orders.customer" },
      { name: "amount", data_type: "NUMERIC", quantity_ledger: true },
    ] },
    profileDetails: { tables: [{
      name: "invoices",
      columns: [
        { name: "customer", field_type: "LINK(customers)", required: true },
        { name: "amount", field_type: "decimal", currency: "EUR", quantity_ledger: true },
      ],
    }] },
  });
  assert.equal(result.columns[0].linkTarget, "customers");
  assert.equal(result.columns[0].generated, true);
  assert.equal(result.columns[0].readOnly, true);
  assert.equal(result.columns[0].generatedFrom, "orders.customer");
  assert.equal(result.columns[1].quantityLedger, true);
  assert.equal(result.columns[1].currency, "EUR");
  assert.equal(result.columns[1].generated, undefined);
  assert.equal(result.columns[1].nullable, undefined);
});

test("surfaces malformed behavior fields while retaining valid behavior metadata", () => {
  const result = setup({
    structure: { columns: [{ name: "valid" }, { name: "invalid" }, { name: "partial" }] },
    profileDetails: { tables: [{
      name: "invoices",
      columns: [{ name: "valid" }, { name: "invalid" }, { name: "partial" }],
      column_behaviors: {
        valid: {
          generated: true,
          readOnly: true,
          generatedFrom: "orders.total",
          columnId: 7,
          renameable: false,
          extra: "ignored",
        },
        invalid: {
          generated: "yes",
          read_only: 1,
          generated_from: 42,
          column_id: Number.POSITIVE_INFINITY,
          renameable: "no",
        },
        partial: { generated: "yes", read_only: true, column_id: 3 },
      },
    }] },
  });

  assert.equal(result.sources.profileDetails, "malformed");
  assert.deepEqual(result.columns.find((column) => column.name === "valid"), {
    name: "valid",
    logicalType: undefined,
    physicalType: undefined,
    required: undefined,
    nullable: undefined,
    readOnly: true,
    generated: true,
    generatedFrom: "orders.total",
    quantityLedger: undefined,
    currency: undefined,
    linkTarget: undefined,
    carryRule: undefined,
  });
  assert.equal(result.columns.find((column) => column.name === "invalid")?.readOnly, undefined);
  assert.equal(result.columns.find((column) => column.name === "invalid")?.generated, undefined);
  assert.equal(result.columns.find((column) => column.name === "invalid")?.generatedFrom, undefined);
  assert.equal(result.columns.find((column) => column.name === "partial")?.readOnly, true);
  assert.equal(result.columns.find((column) => column.name === "partial")?.generated, undefined);
});

test("marks unavailable and malformed payloads explicitly", () => {
  const unavailable = effectiveTableSetup({ tableName: "invoices", selectedProfile: "branch" });
  assert.equal(unavailable.sources.structure, "unavailable");
  assert.equal(unavailable.sources.profileDetails, "unavailable");
  assert.equal(unavailable.sources.carryRules, "unavailable");
  assert.deepEqual(unavailable.navigation, { state: "unavailable" });
  assert.deepEqual(unavailable.columns, []);

  const malformed = setup({
    structure: { columns: "wrong" },
    profileDetails: { tables: [{ name: "invoices", columns: "wrong", global: true }] },
    navigation: { global: "id", table_override: null, effective: "position" },
  });
  assert.equal(malformed.sources.structure, "malformed");
  assert.equal(malformed.sources.profileDetails, "malformed");
  assert.deepEqual(malformed.navigation, { state: "malformed" });

  const partiallyMalformed = setup({
    structure: { columns: [{ name: "valid", read_only: false }, null, { name: "" }] },
    profileDetails: { tables: [{ name: "invoices", columns: [{ name: "valid" }, "bad"] }] },
  });
  assert.equal(partiallyMalformed.sources.structure, "malformed");
  assert.equal(partiallyMalformed.sources.profileDetails, "malformed");
  assert.deepEqual(partiallyMalformed.columns.map((column) => column.name), ["valid"]);
  assert.equal(partiallyMalformed.columns[0].readOnly, false);

  const missingLogicalColumns = setup({
    profileDetails: { tables: [{ name: "invoices", column_behaviors: {} }] },
  });
  assert.equal(missingLogicalColumns.sources.profileDetails, "malformed");

  const partiallyMalformedBehaviors = setup({
    structure: { columns: [{ name: "valid", generated: false }, { name: "other", generated: false }] },
    profileDetails: { tables: [{
      name: "invoices",
      columns: [{ name: "valid", generated: false }, { name: "other", generated: false }],
      column_behaviors: { valid: { generated: true }, broken: null },
    }] },
  });
  assert.equal(partiallyMalformedBehaviors.sources.profileDetails, "malformed");
  assert.equal(partiallyMalformedBehaviors.columns.find((column) => column.name === "valid")?.generated, true);
  assert.equal(partiallyMalformedBehaviors.columns.find((column) => column.name === "other")?.generated, false);

  assert.equal(setup({ profileDetails: { tables: [] } }).sources.profileDetails, "not-found");
  assert.deepEqual(setup({ navigation: { global: "sideways" } }).navigation, { state: "malformed" });
});
