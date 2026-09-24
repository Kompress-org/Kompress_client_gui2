import test from "node:test";
import assert from "node:assert/strict";
import { beginRequest, beginSwitch, advanceGeneration, currentGeneration, isSwitching, commitSwitch, isSwitchCommitted } from "./context.ts";

test("switching drains existing commands and prevents new commands from starting", async () => {
  const request = beginRequest();
  let acquired = false;
  const waiting = beginSwitch().then((finish) => { acquired = true; return finish; });
  assert.equal(isSwitching(), true);
  assert.throws(() => beginRequest(), /changing/);
  await Promise.resolve();
  assert.equal(acquired, false);
  request.check();
  request.finish();
  const finish = await waiting;
  assert.equal(acquired, true);
  finish();
  const next = beginRequest();
  next.check(); next.finish();
});

test("a cancelled switch leaves the generation and existing context intact", async () => {
  const generation = currentGeneration();
  const finish = await beginSwitch();
  await assert.rejects(beginSwitch(), /already in progress/);
  finish();
  assert.equal(currentGeneration(), generation);
  assert.equal(isSwitching(), false);
});

test("a stuck command times out the switch without wedging future requests", async () => {
  const request = beginRequest();
  await assert.rejects(beginSwitch(5), /still running/);
  assert.equal(isSwitching(), false);
  request.check(); request.finish(); request.finish();
  const finish = await beginSwitch();
  finish();
});

test("a late response from the previous account is rejected", () => {
  const old = beginRequest();
  advanceGeneration();
  assert.throws(() => old.check(), /previous connection/);
  old.finish();
  const current = beginRequest();
  current.check(); current.finish();
});

test("only a committed switch advances the context and permits the intentional reload", async () => {
  const generation = currentGeneration();
  const finish = await beginSwitch();
  assert.equal(isSwitchCommitted(), false);
  commitSwitch();
  assert.equal(currentGeneration(), generation + 1);
  assert.equal(isSwitchCommitted(), true);
  finish();
  assert.equal(isSwitchCommitted(), false);
});
