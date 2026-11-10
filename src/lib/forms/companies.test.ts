import assert from "node:assert/strict";
import test from "node:test";
import { companyIdentity, isCompanyTable, COMPANY_DIRECTORY_TABLE, COMPANY_DIRECTORY_MODULE, CompanySource, CompanyDirectory, parseCompanyDirectory, hasCompanyDraft } from "./companies.ts";
import { buildRecordFieldDefinitions } from "./recordFields.ts";
import { DRAFT_SNAPSHOT_VERSION, readDraftSnapshot, writeDraftSnapshot, type DraftSnapshot } from "./draftSnapshot.ts";
import { createEmptyFormState, pendingLinkHydrations, recomputeUnsavedChanges, resetToEmpty } from "./state.ts";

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

test("company links have no generated source selector", () => {
  const fields = buildRecordFieldDefinitions([
    { name: "Other", data_type: "TEXT" },
    { name: "Buyer", data_type: "BIGINT" },
  ], { tables: [{ name: "orders", columns: [
    { name: "Other", field_type: "text" },
    { name: "Buyer", field_type: "link(company_directory)" },
  ], column_behaviors: {} }] }, "orders");
  assert.deepEqual(fields.map((field) => field.dataKey), ["Other", "Buyer"]);
  assert.equal(fields[1].valueSource, undefined);
  assert.equal(fields[1].sourcedBy, undefined);
  assert.equal(fields[1].isComputed, false);
  assert.equal(parseCompanyDirectory(CompanyDirectory.SkCz), CompanyDirectory.SkCz);
  assert.equal(parseCompanyDirectory(0), undefined);
  assert.equal(parseCompanyDirectory(99), undefined);
  assert.equal(parseCompanyDirectory("1"), undefined);
});
