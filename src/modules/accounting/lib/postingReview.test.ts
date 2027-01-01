import assert from "node:assert/strict";
import test from "node:test";
import { needsNewPreview, postingOperation } from "./postingReview.ts";
import type { ReviewedPosting } from "./postingTemplates.ts";

const reviewed: ReviewedPosting = {
  templateId: "9007199254740993", document: "FA1", date: "2026-12-31",
  inputs: { suma: "10.50", ucet: "311001" }, reviewToken: "first",
};
function ids() {
  let next = 0;
  return () => ({ id: `operation-${++next}`, createdAt: "2026-12-31T10:00:00Z" });
}

test("posting the same values again repeats one operation, also after a new preview of them", () => {
  const create = ids();
  const first = postingOperation(null, reviewed, create);
  assert.equal(postingOperation(first, reviewed, create), first);
  assert.equal(postingOperation(first, { ...reviewed, reviewToken: "second" }, create), first);
  // The order the values came in does not make them other values.
  assert.equal(postingOperation(first, { ...reviewed, inputs: { ucet: "311001", suma: "10.50" } }, create), first);
});

test("any other value is another operation", () => {
  const create = ids();
  const first = postingOperation(null, reviewed, create);
  for (const other of [
    { ...reviewed, templateId: "9007199254740992" }, { ...reviewed, document: "FA2" }, { ...reviewed, date: "2027-01-01" },
    { ...reviewed, inputs: { ...reviewed.inputs, suma: "10.5" } }, { ...reviewed, inputs: { suma: "10.50" } },
  ]) assert.notEqual(postingOperation(first, other, create).id, first.id);
});

test("only a refusal for the present state asks for a new preview", () => {
  for (const code of [9, 10]) assert.equal(needsNewPreview(JSON.stringify({ kind: "grpc", code })), true);
  // The rows may be posted already. The same review and operation have to answer for them.
  for (const code of [2, 4, 13, 14]) assert.equal(needsNewPreview({ kind: "grpc", code }), false);
  for (const other of [{ kind: "grpc", code: 3 }, { kind: "grpc", code: 7 }, "Connection closed", new Error("FailedPrecondition"), null]) {
    assert.equal(needsNewPreview(other), false);
  }
});
