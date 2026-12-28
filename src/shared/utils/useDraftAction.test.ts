import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { registerInteractionDialogHandler } from "./confirmService.ts";
import { createDraftAction } from "./useDraftAction.ts";

afterEach(() => registerInteractionDialogHandler(null));

test("a draft action runs once after approval and never on cancel or dismiss", async () => {
  const guard = createDraftAction();
  guard.bind();
  let writes = 0;
  let prompts = 0;
  const start = () => guard.run({ title: "Discard?" }, () => { writes++; });
  for (const result of ["cancel", null, "confirm"]) {
    registerInteractionDialogHandler(async () => { prompts++; return result; });
    const first = start();
    assert.equal(await start(), false);
    assert.equal(await first, result === "confirm");
  }
  assert.equal(prompts, 3);
  assert.equal(writes, 1);
});

test("a changed or unmounted draft invalidates approval and a clean action skips the dialog", async () => {
  const guard = createDraftAction();
  let writes = 0;
  const write = () => { writes++; };
  const unbind = guard.bind();
  const first = guard.run(async () => true, write);
  unbind();
  const remove = guard.bind();
  assert.equal(await first, false);
  assert.equal(await guard.run(null, write), true);
  const last = guard.run(async () => true, write);
  remove();
  assert.equal(await last, false);
  assert.equal(await guard.run(null, write), false);
  assert.equal(writes, 1);
});

test("a callback kept by an older draft cannot ask or apply to the current target", async () => {
  const guard = createDraftAction();
  const previous = {};
  const current = {};
  const remove = guard.bind(previous);
  guard.bind(current);
  remove();
  const unexpected = () => assert.fail("stale draft");
  assert.equal(await guard.run(unexpected, unexpected, previous), false);
  assert.equal(await guard.run(null, () => {}, current), true);
});
