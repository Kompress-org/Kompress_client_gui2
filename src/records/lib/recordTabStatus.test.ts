import assert from "node:assert/strict";
import test from "node:test";

import { recordTabCanClose, recordTabStatus } from "./recordTabStatus.ts";

test("record tab status follows saving, error, dirty, clean precedence", () => {
  assert.equal(recordTabStatus({ dirty: true, saving: true, saveError: "failed" }), "saving");
  assert.equal(recordTabStatus({ dirty: true, saving: false, saveError: "failed" }), "error");
  assert.equal(recordTabStatus({ dirty: true, saving: false, saveError: "" }), "dirty");
  assert.equal(recordTabStatus({ dirty: false, saving: false, saveError: "" }), "clean");
});

test("record tabs cannot close during a save", () => {
  assert.equal(recordTabCanClose({ saving: true }), false);
  assert.equal(recordTabCanClose({ saving: false }), true);
});
