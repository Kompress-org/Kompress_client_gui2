import assert from "node:assert/strict";
import test from "node:test";
import { companyIdentity, CompanySource, hasCompanyDraft } from "./companies.ts";
import { DRAFT_SNAPSHOT_VERSION, readDraftSnapshot, writeDraftSnapshot, type DraftSnapshot } from "./draftSnapshot.ts";
import { createEmptyFormState, pendingLinkHydrations, recomputeUnsavedChanges, resetToEmpty } from "./state.ts";

test("an unfinished IČO lookup is dirty without being a stored reference", () => {
  const form = createEmptyFormState("profile", "orders", [{
    originalDisplayName: "Company", displayName: "Company", dataKey: "company",
    dataType: "link(company_selections)", isLink: true, isComputed: false, linkTargetTable: "company_selections",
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
  const details = { name: "Company", registration_number: "00123456", country_code: "SK", address: "" };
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
