import assert from "node:assert/strict";
import test from "node:test";
import { canApprove, CheckOutcome, collectCompanyChanges, prepareCompanyApprovals, type CompanyChange } from "./companyUpdates.ts";
import { CompanySource } from "./companies.ts";
import type { OwnerMovePreview } from "./ownerMoves.ts";

const effective = {
  source_revision: "9007199254740992", data: { name: "Original", tax_id: "" }, row_display_values: ["Original"],
};
const update = {
  source_revision: "9007199254740993", data: { name: "Updated", tax_id: "123" }, row_display_values: ["Updated"],
  changed_fields: ["name", "tax_id"],
};
const change: CompanyChange = {
  rowId: "9007199254740995", requiresImpactReview: false, proposal: "opaque", source: CompanySource.SlovakRpo,
  link: { id: "42", status: 1, effective, available_update: update }, outcome: CheckOutcome.Changed,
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

test("whole company review requires both visible link revisions and an exact decision", () => {
  const withLink = (fields: Partial<CompanyChange["link"]>) => canApprove({ ...change, link: { ...change.link, ...fields } });
  assert.equal(canApprove(change), true);
  assert.equal(canApprove({ ...change, outcome: CheckOutcome.Terminated }), true);
  assert.equal(withLink({ available_update: { ...update, source_revision: effective.source_revision } }), false);
  assert.equal(withLink({ available_update: { ...update, source_revision: "1" } }), false);
  assert.equal(withLink({ available_update: { ...update, source_revision: Number(update.source_revision) as unknown as string } }), false);
  assert.equal(withLink({ effective: null }), false);
  assert.equal(withLink({ available_update: null }), false);
  assert.equal(withLink({ status: 3 }), false);
  assert.equal(withLink({ available_update: { ...update, changed_fields: ["name", "hidden"] } }), false);
  assert.equal(canApprove({ ...change, proposal: null }), false);
  assert.equal(canApprove({ ...change, outcome: CheckOutcome.Unavailable }), false);
  assert.equal(canApprove({ ...change, outcome: CheckOutcome.NotFound }), false);
});

test("whole company review permits a later revision that returned to the saved values", () => {
  const returned = { ...effective, source_revision: "9007199254740994", changed_fields: [] };
  assert.equal(canApprove({ ...change, link: { ...change.link, available_update: returned } }), true);
});

const affected = { ...change, requiresImpactReview: true };
const impact = (token: string): OwnerMovePreview => ({
  preview_token: token, changes: [], underlying_copies: [], records: [], owner: null, hidden_records: 0, refreshed_sources: [],
});
const review: Parameters<typeof prepareCompanyApprovals>[2] = {
  current: () => true,
  preview: async proposal => impact("confirmed " + proposal),
  confirm: async () => true,
};

test("company impact review binds each selected row to its own preview", async () => {
  const ordinary = { ...change, rowId: "2", proposal: "plain" };
  const last = { ...affected, rowId: "3", proposal: "last" };
  const calls: string[] = [];
  const result = await prepareCompanyApprovals([affected, ordinary, last], false, {
    ...review,
    preview: async proposal => {
      calls.push(proposal);
      return impact("confirmed " + proposal);
    },
    confirm: async previews => {
      calls.push(previews.map(p => p.id).join(","));
      return true;
    },
  });
  assert.deepEqual(calls, ["opaque", "last", change.rowId + ",3"]);
  assert.deepEqual(result?.map(a => [a.proposal, a.preview_token]), [
    ["opaque", "confirmed opaque"], ["plain", ""], ["last", "confirmed last"],
  ]);
});

test("company impact review cancels the batch on dismissal, session change or blocked or overlapping records", async () => {
  const prepare = (override: Partial<typeof review>) => prepareCompanyApprovals([affected], false, { ...review, ...override });
  assert.equal(await prepare({ confirm: async () => false }), null);
  let current = true;
  assert.equal(await prepare({
    current: () => current, confirm: async () => { current = false; return true; },
  }), null);
  const target = { table_name: "Stock", id: "5", changes: [], blocked_columns: ["Quantity"] };
  assert.equal(await prepare({ preview: async () => ({ ...impact("valid"), records: [target] }) }), null);
  assert.equal(await prepare({ preview: async () => impact("") }), null);
  const shared = { ...impact("valid"), records: [{ ...target, blocked_columns: [] }] };
  const second = { ...affected, rowId: "2", proposal: "another" };
  assert.equal(await prepareCompanyApprovals([affected, second], false, {
    ...review, preview: async () => shared,
  }), null);
});

test("company impact review skips previews for keeping a copy and for ordinary copied links", async () => {
  const unexpected = async (): Promise<never> => { throw new Error("Unexpected review"); };
  const noPreview = { ...review, preview: unexpected };
  const kept = await prepareCompanyApprovals([affected], true, { ...noPreview });
  assert.deepEqual(kept, [{ proposal: "opaque", keep_current: true, preview_token: "" }]);
  assert.equal((await prepareCompanyApprovals([change], false, noPreview))?.[0].preview_token, "");
  assert.equal(await prepareCompanyApprovals([change], false, {
    ...noPreview, confirm: async () => false,
  }), null);
});

test("accepting or keeping ordinary registry rows requires one decision for the whole batch", async () => {
  const rows = [change, { ...change, rowId: "7", proposal: "second" }];
  for (const keep of [false, true]) {
    let decisions = 0;
    const approvals = await prepareCompanyApprovals(rows, keep, {
      ...review,
      confirm: async previews => {
        decisions++;
        assert.deepEqual(previews, []);
        return false;
      },
    });
    assert.equal(decisions, 1);
    assert.equal(approvals, null);
  }
});
