import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../shared/test/loadSource.ts";

const { confirmRoleChange, permissionDraftSummary, refreshAssignments } =
  loadSource("auth/permissionChanges") as typeof import("./permissionChanges");

const target = { role: "Auditors", draftCount: 0, canWriteDirectly: true, hasDirect: true, canRemove: true };
const current = () => true;

test("immediate role actions name the role, unfiltered scope, inherited sessions and exact action", async () => {
  for (const [action, label, consequence] of [
    ["read-everything", "Read everything", /write permissions stay/],
    ["full-everything", "Full access", /deletion, import and export/],
    ["start-over", "Start over", /denials.*restore access inherited/],
    ["remove", "Remove role", /Permanently remove/],
  ] as const) {
    let prompts = 0;
    const accepted = await confirmRoleChange(action, target, async request => {
      prompts++;
      assert.match(String(request.title), /Auditors/);
      assert.equal(request.confirmLabel, label);
      assert.equal(request.destructive, true);
      assert.match(String(request.description), consequence);
      assert.match(String(request.description), /all profiles and tables, regardless of filters/);
      assert.match(String(request.description), /inherits from it will be signed out/);
      return true;
    }, current);
    assert.equal(prompts, 1);
    assert.equal(accepted, true);
    assert.equal(await confirmRoleChange(action, target, async () => false, current), false);
  }
});

test("permission shortcuts reject staged grants and stale confirmations and respect removal eligibility", async () => {
  const unexpected = async () => assert.fail("This action must not prompt");
  for (const action of ["read-everything", "full-everything", "start-over"] as const) {
    assert.equal(await confirmRoleChange(action, { ...target, draftCount: 1 }, unexpected, current), false);
    assert.equal(await confirmRoleChange(action, { ...target, canWriteDirectly: false }, unexpected, current), false);
  }
  assert.equal(await confirmRoleChange("start-over", { ...target, hasDirect: false }, unexpected, current), false);
  assert.equal(await confirmRoleChange("remove", { ...target, canRemove: false }, unexpected, current), false);
  let active = true;
  const answer = await confirmRoleChange("remove", { ...target, draftCount: 2, canWriteDirectly: false }, async request => {
    assert.match(String(request.description), /Unsaved permission changes.*Auditors.*2/);
    active = false;
    return true;
  }, () => active);
  assert.equal(answer, false);
});

test("saving one assignment keeps pending roles for others without reviving untouched or removed users", () => {
  const prior = ["Ada", "Bela", "Cyril", "Dana"].map(username => ({ username, role: "Old" }));
  const refreshed = [
    { username: "Ada", role: "Auditors" },
    { username: "Bela", role: "Old" },
    { username: "Cyril", role: "Changed elsewhere" },
    { username: "Eli", role: "New" },
  ];
  const drafts = { Ada: "Auditors", Bela: "Reviewers", Cyril: "Old", Dana: "Reviewers" };
  assert.deepEqual(refreshAssignments(prior, refreshed, drafts), {
    Ada: "Auditors", Bela: "Reviewers", Cyril: "Changed elsewhere", Eli: "New",
  });
  assert.deepEqual(refreshAssignments([], refreshed, {}), {
    Ada: "Auditors", Bela: "Old", Cyril: "Changed elsewhere", Eli: "New",
  });
});

test("permissions tab changes cover all draft types in one discard prompt and skip clean pages", () => {
  const clean = { role: "Auditors", grants: 0, assignments: 0, newRole: false, password: false, policy: false };
  assert.equal(permissionDraftSummary(clean), "");
  const summary = permissionDraftSummary({ ...clean, grants: 3, assignments: 2, newRole: true, password: true, policy: true });
  assert.match(summary, /Auditors.*3/);
  assert.match(summary, /assignments.*2/);
  assert.match(summary, /new role/);
  assert.match(summary, /password/);
  assert.match(summary, /sign-in requirements/);
});
