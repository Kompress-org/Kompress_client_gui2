import assert from "node:assert/strict";
import test from "node:test";
import { deliveryPath, deliveryTarget, newVersionWarning, SendingState, sendingView, sendingViews, type InvoiceSending } from "./sending.ts";
import type { Delivery } from "./api.ts";
import { DeliveryStatus } from "./delivery.ts";
import { Protocol, TransferStatus } from "./postman/model.ts";

const sending: InvoiceSending = {
  document_revision: { profile_name: "A & B", document_id: "9007199254740993", expected_version_number: 2 },
  state: SendingState.Unconfirmed, can_send: false, can_credit: false, due_date: "", delivery_id: "9007199254740995",
  delivery_channel: "Peppol", environment: 0,
};

test("every state is shown, and an open one leads to its delivery", () => {
  for (const state of Object.values(SendingState)) assert.ok(sendingViews[state].label);
  assert.deepEqual(Object.values(SendingState).filter(state => sendingViews[state].opensDelivery), [
    SendingState.Sending, SendingState.Unconfirmed, SendingState.Sent, SendingState.NotDelivered, SendingState.EarlierUnconfirmed,
  ]);
  assert.deepEqual(Object.values(SendingState).filter(state => sendingViews[state].tone === "success"), [SendingState.Sent]);
  assert.equal(sendingViews[SendingState.EarlierSent].help, "documents-xml-earlier-sent");
});

test("only the selected transfer can show delivery, automatic archive retry and completion", () => {
  const sent = { ...sending, state: SendingState.Sent };
  const upload = { id: sent.delivery_id, channel: sent.delivery_channel, protocol: Protocol.Ipostar,
    status: DeliveryStatus.Accepted, archive_requested: true, tracking: { transfer: TransferStatus.Queued } } as Delivery;
  assert.equal(sendingView(sent, upload).label, "einvoicing-pending");
  const delivered = { ...upload, tracking: { ...upload.tracking!, transfer: TransferStatus.Sent } };
  assert.equal(sendingView(sent, delivered).label, "documents-xml-delivered");
  assert.equal(sendingView(sent, delivered).help, "delivery-archive-pending");
  const archived = { ...delivered, archive_id: "9223372036854775807" };
  assert.equal(sendingView(sent, archived).help, "documents-xml-done");
  assert.equal(sendingView(sent, { ...archived, id: "1" }).help, undefined);
  assert.equal(sendingView(sent, { ...archived, channel: "other" }).help, undefined);
  assert.equal(sendingView({ ...sent, state: SendingState.NotDelivered }, archived).tone, "error");
  assert.equal(sendingView(sent, { ...archived, protocol: Protocol.SapiSk }).label, "documents-xml-sent");
});

test("a new version is warned about once the invoice went out or may have", () => {
  for (const state of [SendingState.Sent, SendingState.IssuedWithoutTransfer, SendingState.EarlierSent]) {
    assert.equal(newVersionWarning(state), "documents-xml-earlier-sent");
  }
  for (const state of [SendingState.Sending, SendingState.Unconfirmed, SendingState.EarlierUnconfirmed]) {
    assert.equal(newVersionWarning(state), "documents-xml-earlier-unconfirmed");
  }
  for (const state of [0, SendingState.NotSent, SendingState.Rejected, SendingState.Failed] as const) {
    assert.equal(newVersionWarning(state), null);
  }
});

test("the delivery link keeps exact IDs and needs a readable delivery", () => {
  const url = new URL(deliveryPath(sending)!, "https://kompress.test");
  assert.equal(url.pathname, "/einvoicing");
  assert.deepEqual(Object.fromEntries(url.searchParams),
    { profile: "A & B", channel: "Peppol", delivery: "9007199254740995" });
  assert.equal(deliveryPath({ ...sending, delivery_id: null }), null);
  assert.deepEqual(deliveryTarget(url.searchParams, "A & B"), { channel: "Peppol", delivery: "9007199254740995" });
  // After a profile switch the old link must not select anything.
  assert.deepEqual(deliveryTarget(url.searchParams, "B"), { channel: "", delivery: undefined });
  assert.deepEqual(deliveryTarget(new URLSearchParams(), "B"), { channel: "", delivery: undefined });
});
