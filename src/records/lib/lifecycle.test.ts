import { test } from "node:test";
import assert from "node:assert/strict";
import { deliveryInfo, lockedColumns, protectedWithoutManualLock, restricted, RecordDelivery, type RecordStatus } from "./lifecycle.ts";

const row: RecordStatus = {
  supported: true, dynamic: true, lockState: "open", manual: false, retired: null, inherited: false,
  ownerTable: null, ownerId: null, ownerRetired: false, deliveryState: RecordDelivery.None, deliveryReason: "", revision: "5",
  lockedColumns: [], availableActions: ["add_manual_lock", "retire"],
};

test("columns filled in by another record are locked while the record itself stays open", () => {
  const draft = { ...row, lockedColumns: [{ column: "Issue date", table: "Zakazka" }, { column: "Seller", table: "" }] };
  const locked = lockedColumns(draft);
  assert.equal(locked.get("Issue date"), "Zakazka");
  // A table the person may not read still locks its column.
  assert.equal(locked.get("Seller"), "");
  assert.equal(locked.get("Note"), undefined);
  assert.equal(restricted(draft), false);
});

test("an owner, another lock or a retirement restricts a record without its own manual lock", () => {
  assert.equal(restricted(row), false);
  assert.equal(restricted({ ...row, supported: false, lockState: "unknown" }), false);
  for (const part of [{ inherited: true }, { lockState: "locked" }, { lockState: "sealed" }, { retired: "2026-01-01T10:00:00Z" }] as const) {
    assert.equal(restricted({ ...row, ...part }), true);
  }
});

test("removing the manual lock says so when the record stays protected", () => {
  const workflow = { ...row, lockState: "locked" as const, manual: false };
  assert.equal(protectedWithoutManualLock("remove_manual_lock", workflow), true);
  assert.equal(protectedWithoutManualLock("remove_manual_lock", { ...row, inherited: true }), true);
  assert.equal(protectedWithoutManualLock("remove_manual_lock", row), false);
  // A restored record with a lock of its own was never expected to become editable.
  assert.equal(protectedWithoutManualLock("restore", workflow), false);
});

test("delivery badges distinguish issued invoices, manual correction and uncertain provider outcomes", () => {
  assert.equal(deliveryInfo(RecordDelivery.None), undefined);
  for (const state of [RecordDelivery.Waiting, RecordDelivery.Delivered, RecordDelivery.Accepted]) {
    assert.equal(deliveryInfo(state)?.tone, "info");
    assert.equal(deliveryInfo(state)?.notice, undefined);
  }
  for (const [state, label, notice] of [
    [RecordDelivery.Undelivered, "einvoicing-undelivered", "einvoicing-give-xml"],
    [RecordDelivery.ReceiverRefused, "einvoicing-receiver-refused", "einvoicing-correct-issued"],
    [RecordDelivery.Refused, "einvoicing-rejected", "einvoicing-fix-refused"],
    [RecordDelivery.NotSent, "einvoicing-not-sent", "einvoicing-fix-refused"],
    [RecordDelivery.SendAgain, "einvoicing-uncertain", "einvoicing-verify-outcome"],
    [RecordDelivery.Unknown, "einvoicing-unknown", "einvoicing-verify-outcome"],
  ] as const) {
    assert.deepEqual(deliveryInfo(state), { label, tone: "warning", notice });
  }
});
