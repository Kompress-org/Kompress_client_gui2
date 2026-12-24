import { test } from "node:test";
import assert from "node:assert/strict";
import { availableActions, restricted, RecordDelivery, type RecordStatus } from "./lifecycle.ts";

const row: RecordStatus = {
  supported: true, dynamic: true, state: "open", manual: false, retired: null, inherited: false,
  ownerTable: null, ownerId: null, ownerRetired: false, deliveryState: RecordDelivery.None, deliveryReason: "", revision: "5",
};

test("a manual unlock is offered only for the record's own lock", () => {
  assert.deepEqual(availableActions(row), ["lock", "retire"]);
  const locked = { ...row, state: "locked" as const };
  assert.equal(availableActions(locked).includes("unlock"), false);
  assert.equal(availableActions({ ...locked, manual: true }).includes("unlock"), true);
  assert.deepEqual(availableActions({ ...locked, manual: true, inherited: true }), []);
  for (const deliveryState of Object.values(RecordDelivery)) {
    const canUnlock = deliveryState === RecordDelivery.None || deliveryState === RecordDelivery.Refused || deliveryState === RecordDelivery.Tested;
    assert.equal(availableActions({ ...locked, manual: true, deliveryState }).includes("unlock"), canUnlock);
  }
  assert.ok(restricted({ ...row, inherited: true }));
});

test("restoring retirement is separate from unlocking and cannot undo a seal", () => {
  const retired = { ...row, manual: true, retired: "2026-01-01T10:00:00Z" };
  assert.deepEqual(availableActions(retired), ["restore"]);
  assert.deepEqual(availableActions({ ...retired, state: "sealed" }), []);
  assert.deepEqual(availableActions({ ...retired, deliveryState: RecordDelivery.Tested }), ["restore"]);
  assert.deepEqual(availableActions({ ...row, supported: false }), []);
})
