import assert from "node:assert/strict";
import test from "node:test";
import { hasId, isLaterRevision, NO_ID, parseInt64 } from "./int64.ts";

test("revisions past 2^53 are told apart and ordered by value", () => {
  // As numbers these two are the same.
  assert.equal(Number("9007199254740992"), Number("9007199254740993"));
  assert.equal(isLaterRevision("9007199254740993", "9007199254740992"), true);
  assert.equal(isLaterRevision("9007199254740992", "9007199254740993"), false);
  assert.equal(isLaterRevision("9223372036854775807", "9223372036854775807"), false);
  // Text would put 9 after 10.
  assert.equal(isLaterRevision("10", "9"), true);
});

test("zero is no ID although its text is truthy", () => {
  assert.ok(NO_ID);
  for (const none of [NO_ID, "", null, undefined]) assert.equal(hasId(none), false);
  for (const id of ["1", "10", "9007199254740993", "9223372036854775807"]) assert.equal(hasId(id), true);
});

test("a typed whole number keeps every digit and has to fit 64 bits", () => {
  for (const text of ["0", "-7", "9007199254740993", "9223372036854775807", "-9223372036854775808"]) assert.equal(parseInt64(text), text);
  assert.equal(parseInt64("007"), "7");
  assert.equal(parseInt64("-0"), "0");
  for (const text of ["", " 1", "1.0", "1e3", "x", "9223372036854775808", "-9223372036854775809"]) assert.equal(parseInt64(text), undefined);
});
