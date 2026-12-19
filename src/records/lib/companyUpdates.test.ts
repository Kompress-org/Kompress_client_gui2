import assert from "node:assert/strict";
import test from "node:test";
import { canApprove, CheckOutcome, collectCompanyChanges, type CompanyChange } from "./companyUpdates.ts";
import { CompanySource } from "./companies.ts";

const saved = {
  version: "9007199254740992", data: { name: "Original", tax_id: "" }, row_display_values: ["Original"],
};
const newer = {
  version: "9007199254740993", data: { name: "Updated", tax_id: "123" }, row_display_values: ["Updated"],
  changed_fields: ["name", "tax_id"],
};
const change: CompanyChange = {
  rowId: "9007199254740995", proposal: "opaque", source: CompanySource.SlovakRpo,
  link: { id: "42", status: 1, saved, newer }, outcome: CheckOutcome.Changed,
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

test("whole company review requires both visible link versions and an exact decision", () => {
  const withLink = (fields: Partial<CompanyChange["link"]>) => canApprove({ ...change, link: { ...change.link, ...fields } });
  assert.equal(canApprove(change), true);
  assert.equal(canApprove({ ...change, outcome: CheckOutcome.Terminated }), true);
  assert.equal(withLink({ newer: { ...newer, version: saved.version } }), false);
  assert.equal(withLink({ newer: { ...newer, version: "1" } }), false);
  assert.equal(withLink({ newer: { ...newer, version: Number(newer.version) } }), false);
  assert.equal(withLink({ saved: null }), false);
  assert.equal(withLink({ newer: null }), false);
  assert.equal(withLink({ status: 3 }), false);
  assert.equal(withLink({ newer: { ...newer, changed_fields: ["name", "hidden"] } }), false);
  assert.equal(canApprove({ ...change, proposal: null }), false);
  assert.equal(canApprove({ ...change, outcome: CheckOutcome.Unavailable }), false);
  assert.equal(canApprove({ ...change, outcome: CheckOutcome.NotFound }), false);
});

test("whole company review permits a later version that returned to the saved values", () => {
  const returned = { ...saved, version: "9007199254740994", changed_fields: [] };
  assert.equal(canApprove({ ...change, link: { ...change.link, newer: returned } }), true);
});
