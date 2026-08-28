import assert from "node:assert/strict";
import test from "node:test";
import { archivedTargetFromHit, archivedVersionFromHit } from "./historyVersionTarget.ts";

test("normalizes all archived history version aliases", () => {
  assert.equal(archivedVersionFromHit({ id: 1, version_number: "4" }), 4);
  assert.equal(archivedVersionFromHit({ id: 1, versionNumber: 5 }), 5);
  assert.equal(archivedVersionFromHit({ id: 1, rowVersion: 6 }), 6);
});

test("builds an exact archived handoff using hit identity and fallbacks", () => {
  assert.deepEqual(
    archivedTargetFromHit({ id: "42", version_number: 3, profile_name: "archive", table_name: "orders" }, "fallback", "rows"),
    { profile: "archive", table: "orders", id: "42", version: 3 },
  );
  assert.deepEqual(archivedTargetFromHit({ id: 9, versionNumber: 2 }, "acme", "invoices"), {
    profile: "acme", table: "invoices", id: "9", version: 2,
  });
});

test("rejects malformed persisted or search versions", () => {
  assert.equal(archivedTargetFromHit({ id: 1, version_number: 0 }, "acme", "invoices"), null);
  assert.equal(archivedTargetFromHit({ id: 1, versionNumber: 1.5 }, "acme", "invoices"), null);
  assert.equal(archivedTargetFromHit({ id: 1, version: "nope" }, "acme", "invoices"), null);
});
