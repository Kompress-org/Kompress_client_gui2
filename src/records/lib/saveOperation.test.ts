import assert from "node:assert/strict";
import test from "node:test";
import { saveOperation } from "./saveOperation.ts";

const now = Date.parse("2026-10-30T12:00:00Z");

test("a draft keeps its key across redone saves", () => {
  const first = saveOperation(undefined, now);
  assert.equal(first.created_at, "2026-10-30T12:00:00.000Z");
  assert.equal(saveOperation(first, now + 60 * 60 * 1000), first);
});

test("a key the server would refuse for its age is replaced", () => {
  const first = saveOperation(undefined, now);
  const next = saveOperation(first, now + 23 * 60 * 60 * 1000);
  assert.notEqual(next.id, first.id);
  assert.equal(next.created_at, new Date(now + 23 * 60 * 60 * 1000).toISOString());
});
