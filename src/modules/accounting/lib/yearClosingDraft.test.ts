import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { registerInteractionDialogHandler } from "../../../shared/utils/confirmService.ts";
import { runGuardedAction } from "../../../shared/utils/guardedAction.ts";
import { appliedYearClosingDraft, refreshYearClosingDraft, yearClosingDirty, yearClosingDraft, yearClosingKey } from "./yearClosingDraft.ts";

const settings = {
  source_period_id: "12", target_period_id: "13", closing_account: "702", opening_account: "701",
  root_level: 3, allow_partial_roots: false,
};
const saved = refreshYearClosingDraft(yearClosingDraft(), settings);
const mapping = { sourceRoot: "311", targetRoot: "312" };
const edited = { ...saved, closing: "703", opening: "704", level: "4", account: "221", ...mapping };

afterEach(() => registerInteractionDialogHandler(null));

test("year closing keeps edited fields through rule changes and refreshes untouched settings", () => {
  const fresh = { ...settings, closing_account: "705", opening_account: "706", root_level: 5 };
  const draft = { ...saved, closing: "703", level: "", account: "221", ...mapping };
  const next = refreshYearClosingDraft(appliedYearClosingDraft(draft), fresh);
  assert.deepEqual(next, { ...draft, opening: "706", saved: { closing: "705", opening: "706", level: "5" } });
  assert.equal(yearClosingDirty(next), true);
  assert.deepEqual(refreshYearClosingDraft(next, fresh), next);
  assert.deepEqual(refreshYearClosingDraft(edited, settings), edited);
});

test("adding all assets or liabilities preserves an individual account and pending mapping", () => {
  for (const account_type of ["A", "P"] as const) {
    const next = appliedYearClosingDraft(edited, { account_type });
    assert.deepEqual(refreshYearClosingDraft(next, settings), edited);
  }
});

test("cancelling or dismissing a year closing review leaves every draft intact", async () => {
  let draft: ReturnType<typeof yearClosingDraft> = edited;
  let writes = 0;
  const save = () => runGuardedAction(() => true, { title: "Add mapping" }, () => {
    writes++;
    draft = appliedYearClosingDraft(draft, mapping);
  });
  for (const choice of ["cancel", null]) {
    registerInteractionDialogHandler(async () => choice);
    assert.equal(await save(), false);
    assert.deepEqual(draft, edited);
  }
  assert.equal(writes, 0);
  registerInteractionDialogHandler(async () => "confirm");
  assert.equal(await save(), true);
  assert.equal(writes, 1);
  assert.deepEqual(draft, { ...edited, sourceRoot: "", targetRoot: "" });
});

test("year closing saves acknowledge only submitted fields before the preview reloads", () => {
  const submitted = { closing: "703", opening: "704", level: "4" };
  const afterSettings = appliedYearClosingDraft(edited, submitted);
  assert.deepEqual(afterSettings, { ...edited, saved: submitted });
  assert.equal(yearClosingDirty(afterSettings), true);
  const refreshed = refreshYearClosingDraft(afterSettings, { ...settings, closing_account: "703", opening_account: "704", root_level: 4 });
  const afterAccount = appliedYearClosingDraft(refreshed, { account_number: "221" });
  assert.deepEqual(afterAccount, { ...afterSettings, account: null });
  assert.equal(yearClosingDirty(afterAccount), true);
  const afterMapping = appliedYearClosingDraft(afterAccount, mapping);
  assert.deepEqual(afterMapping, yearClosingDraft(submitted));
  assert.equal(yearClosingDirty(afterMapping), false);
});

test("year closing retains newer edits when an earlier submission succeeds", () => {
  assert.deepEqual(appliedYearClosingDraft(edited, { account_number: "222" }), edited);
  assert.deepEqual(appliedYearClosingDraft(edited, { ...mapping, targetRoot: "313" }), edited);
  const pending = appliedYearClosingDraft(edited, { closing: "703", opening: "704", level: "2" });
  const refreshed = refreshYearClosingDraft(pending, { ...settings, closing_account: "703", opening_account: "704", root_level: 2 });
  assert.equal(refreshed.level, "4");
  assert.equal(refreshed.saved.level, "2");
});

test("year closing treats only meaningful edits as dirty and isolates profiles and periods", () => {
  assert.equal(yearClosingDirty({ ...saved, account: "" }), false);
  for (const field of ["closing", "opening", "level", "account", "sourceRoot", "targetRoot"]) {
    assert.equal(yearClosingDirty({ ...saved, [field]: "999" }), true);
  }
  assert.equal(yearClosingDirty(yearClosingDraft(edited.saved)), false);
  const period = { id: "13", previous_period_id: "12" };
  const key = yearClosingKey("books", period);
  assert.equal(yearClosingKey("books", { ...period }), key);
  assert.notEqual(yearClosingKey("other", period), key);
  assert.notEqual(yearClosingKey("books", { ...period, id: "14" }), key);
  assert.notEqual(yearClosingKey("books", { ...period, previous_period_id: "11" }), key);
});
