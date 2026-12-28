import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { registerInteractionDialogHandler } from "./confirmService.ts";
import { runGuardedAction } from "./guardedAction.ts";

afterEach(() => registerInteractionDialogHandler(null));

const review = { title: "Replace script?", confirmLabel: "Replace script", destructive: true };

test("cancel, dismissal and a missing dialog leave the draft and write untouched", async () => {
  const pending = { current: false };
  for (const choice of ["cancel", null, undefined]) {
    registerInteractionDialogHandler(choice === undefined ? null : async () => choice);
    assert.equal(await runGuardedAction(pending, () => true, review, () => assert.fail()), false);
    assert.equal(pending.current, false);
  }
});

test("approval is discarded if the reviewed target changes", async () => {
  let current = true;
  registerInteractionDialogHandler(async () => { current = false; return "confirm"; });
  assert.equal(await runGuardedAction({ current: false }, () => current, review, () => assert.fail()), false);
});

test("double activation is suppressed during both review and writing, including after a rerender", async () => {
  const pending = { current: false };
  const duplicate = () => runGuardedAction(pending, () => true, null, () => assert.fail());
  let writes = 0;
  registerInteractionDialogHandler(async (dialog) => {
    assert.deepEqual(dialog.buttons.map((button) => button.id), ["cancel", "confirm"]);
    assert.equal(await duplicate(), false);
    return "confirm";
  });
  assert.equal(await runGuardedAction(pending, () => true, review, async () => {
    writes++;
    assert.equal(await duplicate(), false);
  }), true);
  assert.equal(writes, 1);
  assert.equal(pending.current, false);
});

test("preflight can stop before opening a stale dialog and errors release the lock", async () => {
  const pending = { current: false };
  let current = true;
  assert.equal(await runGuardedAction(pending, () => current, async (isCurrent) => {
    current = false;
    return isCurrent();
  }, () => assert.fail()), false);
  await assert.rejects(runGuardedAction(pending, () => true, null, () => { throw new Error("refused"); }), /refused/);
  assert.equal(await runGuardedAction(pending, () => true, null, () => {}), true);
});
