import test from "node:test";
import assert from "node:assert/strict";
import { switchSavedConnection } from "./workflow.ts";
import { beginRequest, isSwitching, isSwitchCommitted } from "./context.ts";

test("a failed draft cleanup still waits for themed reload and never reopens the old context", async () => {
  let reloads = 0;
  let finishReload!: () => void;
  let startedReload!: () => void;
  const started = new Promise<void>(resolve => { startedReload = resolve; });
  const ready = new Promise<void>(resolve => { finishReload = resolve; });
  let completed = false;
  const completion = assert.rejects(switchSavedConnection({
    check: async () => {},
    confirm: async () => true,
    select: async () => {},
    discard: () => { throw new Error("Draft cleanup failed"); },
    reload: async () => { reloads++; startedReload(); await ready; },
  }), /Draft cleanup failed/).then(() => { completed = true; });
  await started;
  assert.equal(completed, false);
  finishReload();
  await completion;
  assert.equal(reloads, 1);
  assert.equal(isSwitching(), true);
  assert.equal(isSwitchCommitted(), true);
  assert.throws(() => beginRequest(), /changing/);
});
