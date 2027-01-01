import assert from "node:assert/strict";
import test from "node:test";
import { isLaterRevision } from "./int64.ts";

test("revisions past 2^53 are told apart and ordered by value", () => {
  // As numbers these two are the same.
  assert.equal(Number("9007199254740992"), Number("9007199254740993"));
  assert.equal(isLaterRevision("9007199254740993", "9007199254740992"), true);
  assert.equal(isLaterRevision("9007199254740992", "9007199254740993"), false);
  assert.equal(isLaterRevision("9223372036854775807", "9223372036854775807"), false);
  // Text would put 9 after 10.
  assert.equal(isLaterRevision("10", "9"), true);
});
