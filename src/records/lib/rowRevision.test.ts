import assert from "node:assert/strict";
import test from "node:test";
import { readRowRevision, requireRowRevision } from "./rowRevision.ts";

test("adjacent revisions beyond safe integers survive the form, draft JSON and mutation boundary", () => {
  const values = ["9007199254740992", "9007199254740993", "9223372036854775807"];
  assert.deepEqual(values.map(value => {
    const draft = { rowRevision: readRowRevision(value) };
    return requireRowRevision(JSON.parse(JSON.stringify(draft)).rowRevision);
  }), values);
});

test("unsaved rows cannot supply a revision for an update or deletion", () => {
  for (const value of [undefined, null, 0, "0"]) {
    assert.equal(readRowRevision(value), "0");
    assert.throws(() => requireRowRevision(value));
  }
  for (const value of [Number.MAX_SAFE_INTEGER + 1, "9223372036854775808", "1.5", "-1", "3e8", ""]) {
    assert.throws(() => readRowRevision(value));
  }
});
