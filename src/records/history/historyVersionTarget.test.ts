import assert from "node:assert/strict";
import test from "node:test";
import { savedVersionTargetFromHit, savedVersionFromHit } from "./historyVersionTarget.ts";

test("normalizes all saved history version aliases", () => {
  assert.equal(savedVersionFromHit({ id: 1, version_number: "4" }), "4");
  assert.equal(savedVersionFromHit({ id: 1, versionNumber: 5 }), "5");
  assert.equal(savedVersionFromHit({ id: 1, rowVersion: 6 }), "6");
});

test("builds an exact saved version target using hit identity and fallbacks", () => {
  assert.deepEqual(
    savedVersionTargetFromHit({ id: "42", version_number: 3, profile_name: "archive", table_name: "orders" }, "fallback", "rows"),
    { profile: "archive", table: "orders", id: "42", version: "3" },
  );
  assert.deepEqual(savedVersionTargetFromHit({ id: 9, versionNumber: 2 }, "acme", "invoices"), {
    profile: "acme", table: "invoices", id: "9", version: "2",
  });
});

test("preserves the full decimal int64 version from a history hit", () => {
  const version = "9223372036854775807";
  assert.deepEqual(savedVersionTargetFromHit({ id: 8, version_number: version }, "acme", "invoices"), {
    profile: "acme", table: "invoices", id: "8", version,
  });
});

test("rejects malformed persisted or search versions", () => {
  assert.equal(savedVersionTargetFromHit({ id: 1, version_number: 0 }, "acme", "invoices"), null);
  assert.equal(savedVersionTargetFromHit({ id: 1, versionNumber: 1.5 }, "acme", "invoices"), null);
  assert.equal(savedVersionTargetFromHit({ id: 1, version: "nope" }, "acme", "invoices"), null);
});
