import test from "node:test";
import assert from "node:assert/strict";
import { switchSavedConnection } from "./workflow.ts";
import { beginRequest, isSwitching, isSwitchCommitted } from "./context.ts";

test("a failed draft cleanup still reloads after native selection and never reopens the old context", async () => {
  let reloads = 0;
  await assert.rejects(switchSavedConnection({
    check: async () => {},
    confirm: async () => true,
    select: async () => {},
    discard: () => { throw new Error("Draft cleanup failed"); },
    reload: () => { reloads++; },
  }), /Draft cleanup failed/);
  assert.equal(reloads, 1);
  assert.equal(isSwitching(), true);
  assert.equal(isSwitchCommitted(), true);
  assert.throws(() => beginRequest(), /changing/);
});
