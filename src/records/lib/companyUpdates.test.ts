import assert from "node:assert/strict";
import test from "node:test";
import { canApprove, changedCompanyFields, CheckOutcome, collectCompanyChanges, type CompanyChange } from "./companyUpdates.ts";
import { CompanySource, CompanyStatus } from "./companies.ts";

const company = {
  name: "Original", registration_number: "00123456", country_code: "SK", address: "", street: "",
  postal_code: "", city: "", vat_id: "", tax_id: "", legal_form: "", status: CompanyStatus.Active,
  established_on: "", terminated_on: "", headquarters_address: "", registration_authority: "",
};
const change: CompanyChange = {
  acceptedVersion: "9007199254740992", proposedVersion: "9007199254740993",
  rowId: "9007199254740995", proposal: "opaque", source: CompanySource.SlovakRpo, current: company,
  proposed: { ...company, name: "Updated", tax_id: "123" }, changedFields: [1, 15], outcome: CheckOutcome.Changed,
};

test("a registry review crosses empty pages without rounding the cursor", async () => {
  const calls: string[] = [];
  const rows = await collectCompanyChanges(async cursor => {
    calls.push(cursor);
    return cursor === "0" ? { updates: [], next: "9007199254740993" } : { updates: [change], next: "0" };
  }, () => true);
  assert.deepEqual(calls, ["0", "9007199254740993"]);
  assert.deepEqual(rows, [change]);
});

test("a session change prevents the next registry page from loading", async () => {
  let active = true;
  let pages = 0;
  await collectCompanyChanges(async () => {
    pages++;
    active = false;
    return { updates: [], next: "5" };
  }, () => active);
  assert.equal(pages, 1);
});

test("only complete, understood proposals can be accepted", () => {
  assert.deepEqual(changedCompanyFields(change), ["name", "tax_id"]);
  assert.equal(canApprove(change), true);
  assert.equal(canApprove({ ...change, proposedVersion: change.acceptedVersion }), false);
  assert.equal(canApprove({ ...change, proposedVersion: "1" }), false);
  assert.equal(canApprove({ ...change, proposedVersion: null }), false);
  assert.equal(canApprove({ ...change, proposal: null }), false);
  assert.equal(canApprove({ ...change, proposed: null }), false);
  assert.equal(canApprove({ ...change, changedFields: [1, 999] }), false);
  assert.equal(canApprove({ ...change, outcome: CheckOutcome.Unavailable }), false);
  assert.equal(canApprove({ ...change, outcome: CheckOutcome.NotFound }), false);
});
