import { test } from "node:test";
import assert from "node:assert/strict";
import { availableActions, deliveryInfo, restricted, RecordDelivery, type RecordStatus } from "./lifecycle.ts";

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
    const canUnlock = ([RecordDelivery.None, RecordDelivery.Refused, RecordDelivery.NotSent, RecordDelivery.Tested] as RecordDelivery[])
      .includes(deliveryState);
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

test("delivery badges distinguish issued failures from attempts that can be corrected and sent again", () => {
  assert.equal(deliveryInfo(RecordDelivery.None, false), undefined);
  for (const state of [RecordDelivery.Waiting, RecordDelivery.Delivered, RecordDelivery.Accepted]) {
    assert.equal(deliveryInfo(state, false)?.tone, "info");
    assert.equal(deliveryInfo(state, false)?.notice, undefined);
  }
  for (const [state, label, notice] of [
    [RecordDelivery.Undelivered, "einvoicing-undelivered", "einvoicing-give-xml"],
    [RecordDelivery.ReceiverRefused, "einvoicing-receiver-refused", "einvoicing-correct-issued"],
    [RecordDelivery.Refused, "einvoicing-rejected", "einvoicing-fix-refused"],
    [RecordDelivery.Unknown, "einvoicing-unknown", "einvoicing-verify-outcome"],
  ] as const) {
    assert.deepEqual(deliveryInfo(state, true), { label, tone: "warning", notice });
  }
  assert.equal(deliveryInfo(RecordDelivery.Refused, false)?.notice, undefined);
  // The invoice is fine. Nothing asks for a correction, an unlock or a look at the provider.
  assert.deepEqual(deliveryInfo(RecordDelivery.NotSent, true), { label: "einvoicing-not-sent", tone: "warning" });
  assert.deepEqual(deliveryInfo(RecordDelivery.SendAgain, true), { label: "einvoicing-uncertain", tone: "warning" });
  assert.equal(deliveryInfo(RecordDelivery.Undelivered, false)?.notice, "einvoicing-give-xml");
});
