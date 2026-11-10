import { ValueSourceKind } from "./sourcedValues.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { companyIdentity, isCompanyTable, COMPANY_DIRECTORY_TABLE, COMPANY_DIRECTORY_MODULE, CompanySource, CompanyDirectory, companyFieldDirectory, parseCompanyDirectory, hasCompanyDraft } from "./companies.ts";
import { buildRecordFieldDefinitions } from "./recordFields.ts";
import { DRAFT_SNAPSHOT_VERSION, readDraftSnapshot, writeDraftSnapshot, type DraftSnapshot } from "./draftSnapshot.ts";
import { createEmptyFormState, pendingLinkHydrations, setFieldValue, recomputeUnsavedChanges, resetToEmpty } from "./state.ts";

test("an unfinished IČO lookup is dirty without being a stored reference", () => {
  const form = createEmptyFormState("profile", "orders", [{
    originalDisplayName: "Company", displayName: "Company", dataKey: "company",
    dataType: `link(${COMPANY_DIRECTORY_TABLE})`, isLink: true, isComputed: false, linkTargetTable: COMPANY_DIRECTORY_TABLE,
  }]);
  form.companyQueries = { company: "00123456" };
  recomputeUnsavedChanges(form);
  assert.equal(form.hasUnsavedChanges, true);
  assert.equal(hasCompanyDraft(form.companyQueries), true);
  assert.deepEqual(form.values, [""]);
  assert.deepEqual(pendingLinkHydrations(form), []);
  resetToEmpty(form);
  assert.equal(hasCompanyDraft(form.companyQueries), false);
  assert.equal(form.hasUnsavedChanges, false);
});

test("company identities preserve source and IDs larger than JavaScript safe integers", () => {
  const details = { name: "Company", registration_number: "00123456", country_code: "SK", address: "", street: "", postal_code: "", city: "", vat_id: "", legal_form: "", status: 0 as const, established_on: "", terminated_on: "", headquarters_address: "", registration_authority: "" };
  const registry = { key: { source: CompanySource.SlovakRpo, id: "9007199254740993" }, details };
  const manual = { ...registry, key: { ...registry.key, source: CompanySource.Manual } };
  assert.notEqual(companyIdentity(registry), companyIdentity(manual));
  assert.equal(companyIdentity(registry), "1:9007199254740993");
});

test("draft recovery preserves an unaccepted lookup separately from the link value", () => {
  const items = new Map<string, string>();
  const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value); }, removeItem: (key: string) => { items.delete(key); } };
  const draft: DraftSnapshot = {
    version: DRAFT_SNAPSHOT_VERSION, serverId: "server", user: "user", profile: "profile", table: "orders", recordId: "1",
    fieldKeys: ["company"], values: { company: "" }, baselineValues: { company: "7" }, rowRevision: 1,
    stickyValues: {}, lastRowValues: {}, companyQueries: { company: "00123456" },
  };
  assert.equal(writeDraftSnapshot(storage, draft), true);
  const restored = readDraftSnapshot(storage, draft, ["company"]);
  assert.deepEqual(restored, draft);
  assert.equal(hasCompanyDraft(restored?.companyQueries), true);
  writeDraftSnapshot(storage, { ...draft, companyQueries: { unknown: "text" } });
  assert.equal(readDraftSnapshot(storage, draft, ["company"]), null);
});


test("company fields use the unified directory", () => {
  assert.equal(isCompanyTable(COMPANY_DIRECTORY_TABLE), true);
  assert.equal(COMPANY_DIRECTORY_MODULE, "company_directory");
  assert.equal(isCompanyTable("companies"), false);
  assert.equal(isCompanyTable("skcz_companies"), false);
  assert.equal(isCompanyTable("orders"), false);
  assert.equal(isCompanyTable(undefined), false);
  const details = { name: "Company", registration_number: "00123456", country_code: "CZ", address: "", street: "", postal_code: "", city: "", vat_id: "", legal_form: "", status: 0 as const, established_on: "", terminated_on: "", headquarters_address: "", registration_authority: "" };
  assert.notEqual(companyIdentity({ key: { source: CompanySource.CzechAres, id: "00123456" }, details }),
    companyIdentity({ key: { source: CompanySource.Gleif, id: "54930084UKLVMY22DS16" }, details }));
});

test("source companions map public aliases and clear only their own company and projections", () => {
  const form = createEmptyFormState("profile", "orders", [
    { originalDisplayName: "Company", displayName: "Company", dataKey: "company", dataType: "BIGINT", isLink: true, isComputed: false, linkTargetTable: COMPANY_DIRECTORY_TABLE, sourcedBy: "origin" },
    { originalDisplayName: "Origin", displayName: "Origin", dataKey: "origin", dataType: "TEXT", isLink: false, isComputed: false,
      valueSource: { options: [{ kind: ValueSourceKind.Company, value: "Local registry", directory: CompanyDirectory.SkCz }, { kind: ValueSourceKind.Company, value: "Own records", directory: CompanyDirectory.Manual }] } },
    { originalDisplayName: "Name", displayName: "Name", dataKey: "name", dataType: "TEXT", isLink: false, isComputed: true, linkedValue: { linkColumn: "company", sourceColumn: "name" } },
    { originalDisplayName: "Other", displayName: "Other", dataKey: "other", dataType: "TEXT", isLink: false, isComputed: false },
  ]);
  assert.equal(companyFieldDirectory(form, "company"), undefined);
  setFieldValue(form, 1, "Local registry", true);
  assert.equal(companyFieldDirectory(form, "company"), CompanyDirectory.SkCz);
  form.values[0] = "42";
  form.values[2] = "Saved name";
  form.values[3] = "Keep";
  form.linkDisplayMap[0] = "Saved name";
  form.companyQueries = { company: "Unaccepted query" };
  form.resolvedLinks = { company: { id: "42", status: 0, saved: { version: "7", data: {}, row_display_values: [] } } };
  setFieldValue(form, 1, "Own records", true);
  assert.equal(companyFieldDirectory(form, "company"), CompanyDirectory.Manual);
  assert.deepEqual(form.values, ["", "Own records", "", "Keep"]);
  assert.equal(form.linkDisplayMap[0], undefined);
  assert.equal(form.resolvedLinks.company, undefined);
  assert.equal(hasCompanyDraft(form.companyQueries), false);
  setFieldValue(form, 1, "unknown", true);
  assert.equal(companyFieldDirectory(form, "company"), undefined);
  assert.equal(parseCompanyDirectory(0), undefined);
  assert.equal(parseCompanyDirectory(99), undefined);
  assert.equal(parseCompanyDirectory("1"), undefined);
});

test("generated source rows use server relationships and public option mappings", () => {
  const fields = buildRecordFieldDefinitions([
    { name: "Origin", data_type: "TEXT" },
    { name: "Other", data_type: "TEXT" },
    { name: "Buyer", data_type: "BIGINT" },
  ], { tables: [{ name: "orders", columns: [
    { name: "Origin", field_type: "company_source" },
    { name: "Other", field_type: "text" },
    { name: "Buyer", field_type: "link(company_directory)" },
  ], column_behaviors: { Origin: { generated_from: "Buyer", value_source_options: [
    { kind: ValueSourceKind.Company, value: "Renamed source", directory: CompanyDirectory.International },
  ] }, Buyer: { sourced_by: "Origin" } } }] }, "orders");
  assert.deepEqual(fields.map((field) => field.dataKey), ["Other", "Origin", "Buyer"]);
  assert.deepEqual(fields[1].valueSource, { options: [{ kind: ValueSourceKind.Company, value: "Renamed source", directory: CompanyDirectory.International }] });
  assert.equal(fields[1].isComputed, false);
  assert.equal(fields[2].sourcedBy, "Origin");
});
