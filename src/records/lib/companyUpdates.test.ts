import assert from "node:assert/strict";
import test from "node:test";
import { canApprove, CheckOutcome, collectCompanyChanges, prepareCompanyApprovals, type CompanyChange } from "./companyUpdates.ts";
import { CompanySource } from "./companies.ts";
import { changeReviewStatus, type RecordChangePreview } from "./recordChanges.ts";

const saved = {
  version: "9007199254740992", data: { name: "Original", tax_id: "" }, row_display_values: ["Original"],
};
const newer = {
  version: "9007199254740993", data: { name: "Updated", tax_id: "123" }, row_display_values: ["Updated"],
  changed_fields: ["name", "tax_id"],
};
const change: CompanyChange = {
  rowId: "9007199254740995", requiresImpactReview: false, proposal: "opaque", source: CompanySource.SlovakRpo,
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

const affected = { ...change, requiresImpactReview: true };
const impact = (token: string): RecordChangePreview => ({
  affected_records: [], unlisted_records: 0, dependencies: [], preview_token: token, changes: [], underlying_copies: [], ledgers: [], refreshed_sources: [], conversions: [],
});
const review: Parameters<typeof prepareCompanyApprovals>[2] = {
  current: () => true,
  profiles: async () => [],
  confirmProfiles: async () => true,
  preview: async proposal => impact("confirmed " + proposal),
  confirmImpacts: async previews => !changeReviewStatus(previews).blocked,
};

test("company impact review binds each selected row to its own preview and profiles", async () => {
  const ordinary = { ...change, rowId: "2", proposal: "plain" };
  const last = { ...affected, rowId: "3", proposal: "last" };
  const calls: string[] = [];
  const result = await prepareCompanyApprovals([affected, ordinary, last], false, {
    ...review,
    profiles: async id => [id],
    confirmProfiles: async profiles => { calls.push(profiles.join(",")); return true; },
    preview: async (proposal, profiles) => {
      calls.push(proposal + "/" + profiles[0]);
      return impact("confirmed " + proposal);
    },
    confirmImpacts: async previews => { calls.push(previews.map(p => p.id).join(",")); return true; },
  });
  assert.deepEqual(calls, [change.rowId + ",2,3", "opaque/" + change.rowId, "last/3", change.rowId + ",3"]);
  assert.deepEqual(result?.map(a => [a.proposal, a.preview_token, a.expected_affected_profiles]), [
    ["opaque", "confirmed opaque", [change.rowId]], ["plain", "", ["2"]], ["last", "confirmed last", ["3"]],
  ]);
});

test("company impact review cancels the batch on dismissal, session change or blocked ledgers", async () => {
  const prepare = (override: Partial<typeof review>) => prepareCompanyApprovals([affected], false, { ...review, ...override });
  assert.equal(await prepare({ confirmImpacts: async () => false }), null);
  let current = true;
  assert.equal(await prepare({
    current: () => current, confirmImpacts: async () => { current = false; return true; },
  }), null);
  const target = { table_name: "Stock", id: "5", changes: [], blocked_columns: ["Quantity"] };
  assert.equal(await prepare({ preview: async () => ({ ...impact("valid"), ledgers: [target] }) }), null);
  assert.equal(await prepare({ preview: async () => impact("") }), null);
  const shared = { ...impact("valid"), ledgers: [{ ...target, blocked_columns: [] }] };
  const second = { ...affected, rowId: "2", proposal: "another" };
  assert.equal(await prepareCompanyApprovals([affected, second], false, {
    ...review, preview: async () => shared,
  }), null);
});

test("company impact review skips previews for keeping a version and for ordinary copied links", async () => {
  const unexpected = async (): Promise<never> => { throw new Error("Unexpected review"); };
  const noReview = { ...review, preview: unexpected, confirmImpacts: unexpected };
  const kept = await prepareCompanyApprovals([affected], true, { ...noReview, profiles: unexpected });
  assert.deepEqual(kept, [{ proposal: "opaque", keep_current: true, expected_affected_profiles: [], preview_token: "" }]);
  assert.equal((await prepareCompanyApprovals([change], false, noReview))?.[0].preview_token, "");
  assert.equal(await prepareCompanyApprovals([affected], false, {
    ...noReview, profiles: async () => ["office"], confirmProfiles: async () => false,
  }), null);
});
