import assert from "node:assert/strict";
import test from "node:test";
import { createSetupPauseStore, type Pause } from "./store.ts";

const paused: Pause = { kind: "paused", administrator: "Anna", since: "2026-12-29T10:15:30Z" };
const replacement: Pause = { kind: "paused", administrator: null, since: null };

test("a short setup never shows a pause", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const store = createSetupPauseStore();
  store.subscribe(() => assert.fail("a short pause flashed"));
  store.receive(paused);
  t.mock.timers.tick(999);
  store.receive({ kind: "resync" });
  t.mock.timers.tick(1_000);
  assert.equal(store.getSnapshot(), null);
});

test("a pause appears after one second and resync removes it immediately", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const store = createSetupPauseStore();
  store.receive(paused);
  t.mock.timers.tick(999);
  assert.equal(store.getSnapshot(), null);
  t.mock.timers.tick(1);
  assert.equal(store.getSnapshot(), paused);
  store.receive({ kind: "resync" });
  assert.equal(store.getSnapshot(), null);
});

test("a replacement pause neither restarts the delay nor blinks when visible", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const store = createSetupPauseStore();
  const shown: (Pause | null)[] = [];
  store.subscribe(() => shown.push(store.getSnapshot()));
  store.receive(paused);
  t.mock.timers.tick(800);
  store.receive(replacement);
  t.mock.timers.tick(200);
  assert.deepEqual(shown, [replacement]);
  store.receive(paused);
  assert.deepEqual(shown, [replacement, paused]);
});

test("a lost stream clears both pending and visible pauses", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const store = createSetupPauseStore();
  store.receive(paused);
  t.mock.timers.tick(500);
  store.receive(null);
  t.mock.timers.tick(1_000);
  assert.equal(store.getSnapshot(), null);
  store.receive(replacement);
  t.mock.timers.tick(1_000);
  assert.equal(store.getSnapshot(), replacement);
  store.receive(null);
  assert.equal(store.getSnapshot(), null);
});
