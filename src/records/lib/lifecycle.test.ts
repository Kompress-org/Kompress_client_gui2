import { test } from "node:test";
import assert from "node:assert/strict";
import { availableActions, deliveryInfo, lockedColumns, restricted, RecordDelivery, type RecordStatus } from "./lifecycle.ts";

const row: RecordStatus = {
  supported: true, dynamic: true, lockState: "unlocked", manual: false, retired: null, inherited: false,
  ownerTable: null, ownerId: null, ownerRetired: false, deliveryState: RecordDelivery.None, deliveryReason: "", revision: "5",
  lockedColumns: [],
};

test("columns filled in by another record are locked while the record itself stays open", () => {
  const draft = { ...row, lockedColumns: [{ column: "Issue date", table: "Zakazka" }, { column: "Seller", table: "" }] };
  const locked = lockedColumns(draft);
  assert.equal(locked.get("Issue date"), "Zakazka");
  // A table the person may not read still locks its column.
  assert.equal(locked.get("Seller"), "");
  assert.equal(locked.get("Note"), undefined);
  assert.equal(restricted(draft), false);
  assert.deepEqual(availableActions(draft), availableActions(row));
});

test("a manual unlock is offered only for the record's own lock", () => {
  assert.deepEqual(availableActions(row), ["lock", "retire"]);
  const locked = { ...row, lockState: "locked" as const };
  assert.equal(availableActions(locked).includes("unlock"), false);
  assert.equal(availableActions({ ...locked, manual: true }).includes("unlock"), true);
  assert.deepEqual(availableActions({ ...locked, manual: true, inherited: true }), []);
  for (const deliveryState of Object.values(RecordDelivery)) {
    const canUnlock = ([RecordDelivery.None, RecordDelivery.Refused, RecordDelivery.NotSent, RecordDelivery.Tested] as RecordDelivery[])
      .includes(deliveryState);
    assert.equal(availableActions({ ...locked, manual: true, deliveryState }).includes("unlock"), canUnlock);
  }
  assert.ok(restricted({ ...row, inherited: true }));
});

test("restoring retirement is separate from unlocking and cannot undo a seal", () => {
  const retired = { ...row, manual: true, retired: "2026-01-01T10:00:00Z" };
  assert.deepEqual(availableActions(retired), ["restore"]);
  assert.deepEqual(availableActions({ ...retired, lockState: "sealed" }), []);
  assert.deepEqual(availableActions({ ...retired, deliveryState: RecordDelivery.Tested }), ["restore"]);
  assert.deepEqual(availableActions({ ...row, supported: false }), []);
})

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
