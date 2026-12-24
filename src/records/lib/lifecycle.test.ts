import { test } from "node:test";
import assert from "node:assert/strict";
import { availableActions, restricted, type RecordStatus } from "./lifecycle.ts";

const row: RecordStatus = {
  supported: true, dynamic: true, state: "open", manual: false, retired: null, inherited: false,
  ownerTable: null, ownerId: null, ownerRetired: false, awaitingDelivery: false, revision: "5",
};

test("a manual unlock is offered only for the record's own lock", () => {
  assert.deepEqual(availableActions(row), ["lock", "retire", "seal"]);
  const locked = { ...row, state: "locked" as const };
  assert.equal(availableActions(locked).includes("unlock"), false);
  assert.equal(availableActions({ ...locked, manual: true }).includes("unlock"), true);
  assert.deepEqual(availableActions({ ...locked, manual: true, inherited: true }), []);
  assert.deepEqual(availableActions({ ...locked, manual: true, awaitingDelivery: true }), []);
  assert.ok(restricted({ ...row, inherited: true }));
});

test("restoring retirement is separate from unlocking and cannot undo a seal", () => {
  const retired = { ...row, manual: true, retired: "2026-01-01T10:00:00Z" };
  assert.deepEqual(availableActions(retired), ["restore"]);
  assert.deepEqual(availableActions({ ...retired, state: "sealed" }), []);
  assert.deepEqual(availableActions({ ...row, supported: false }), []);
})
