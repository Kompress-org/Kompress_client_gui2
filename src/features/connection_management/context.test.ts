import test from "node:test";
import assert from "node:assert/strict";
import { beginRequest, beginSwitch, advanceGeneration } from "./context.ts";

test("connection switching waits for pending commands and blocks new ones until finished", () => {
  const request = beginRequest();
  assert.throws(() => beginSwitch(), /current requests/);
  request.finish();
  const finish = beginSwitch();
  assert.throws(() => beginRequest(), /changing/);
  finish();
  const next = beginRequest();
  next.check(); next.finish();
});

test("a late response from the previous account is rejected", () => {
  const old = beginRequest();
  advanceGeneration();
  assert.throws(() => old.check(), /previous connection/);
  old.finish();
  const current = beginRequest();
  current.check(); current.finish();
});
