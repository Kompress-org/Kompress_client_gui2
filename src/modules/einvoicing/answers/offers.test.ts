import test from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { ReceivedDocument } from "../api";
import { receipt } from "../received/testDocument.ts";
import type { Answers, Entry } from "./model";

const { Delivery, Reason, Status, View } = loadSource("modules/einvoicing/answers/model") as typeof import("./model");
const { Act, cameThroughPeppol, maySend, offers, permits } = loadSource("modules/einvoicing/answers/offers") as typeof import("./offers");
const { ibanInFours } = loadSource("modules/einvoicing/answers/InvoiceFacts") as typeof import("./InvoiceFacts");

const entry = (status: Entry["answer"]["status"], delivery: Entry["delivery"] = Delivery.Sent, changes: Partial<Entry> = {}): Entry => ({
  answer: { status, reason_code: null, reason: "" }, created_at: "2026-12-01T10:00:00Z", delivery, saved_decision: null, resolution: null,
  retry_after_seconds: null, from_postman: false, ...changes,
});
const { Approve, Reject } = Act;
const document = (approval: 0 | 1 | 2 | 3, latest: Entry | null = null, changes: Partial<ReceivedDocument> = {}) =>
  receipt({ provider_approval: approval, answer_summary: { environment: 2, latest, answer_by: "" }, ...changes });
const view = (approval: 0 | 1 | 2 | 3, changes: Partial<Answers> = {}): Answers => ({
  allowed: Object.values(Status), can_decide: approval !== 0, revision: "r", state: View.Current, history_read: 1, can_resolve: false, problem: null,
  decision: { approval, decided_at: "", decided_by: "", note: "" }, summary: { environment: 2, latest: null, answer_by: "" }, history: [], ...changes,
});

test("a document offers the buttons of its state in their order", () => {
  assert.deepEqual(offers(document(1), true), [Approve, Reject]);
  assert.deepEqual(offers(document(2), true), [Reject]);
  assert.deepEqual(offers(document(3), true), [Approve]);
  assert.deepEqual(offers(document(0), true), [Approve, Reject]);
});

test("an invoice can be accepted also where only a message does it", () => {
  // Without an approval at the account the message is the whole acceptance.
  assert.deepEqual(offers(document(0, entry(Status.Received)), true), [Approve, Reject]);
  assert.deepEqual(offers(document(0, entry(Status.Accepted)), true), []);
  // The sender of this kind of invoice has to be answered, although it is approved already.
  assert.deepEqual(offers(document(2), true, undefined, true), [Approve, Reject]);
  assert.deepEqual(offers(document(2), true, view(2), true), [Approve, Reject]);
  assert.deepEqual(offers(document(2, entry(Status.Accepted)), true, undefined, true), [Reject]);
  assert.deepEqual(offers(document(2), true, view(2, { allowed: [Status.Paid] }), true), [Reject]);
  assert.deepEqual(offers(document(2, null, { sender_participant_id: "" }), true, undefined, true), [Reject]);
});

test("a rejection the supplier waits for can be told, also when it was made without a word", () => {
  assert.deepEqual(offers(document(3), true, undefined, true), [Reject, Approve]);
  assert.deepEqual(offers(document(3), true, view(3), true), [Reject, Approve]);
  // They know it, or a message can not reach them.
  assert.deepEqual(offers(document(3, entry(Status.Rejected)), true, undefined, true), [Approve]);
  assert.deepEqual(offers(document(3), true, view(3, { allowed: [] }), true), [Approve]);
  assert.deepEqual(offers(document(3, null, { sender_participant_id: "" }), true, undefined, true), [Approve]);
  assert.deepEqual(offers(document(3), true, view(3, { state: View.NotFound, allowed: [] }), true), [Approve]);
});

test("a decision whose message failed can be told later", () => {
  assert.deepEqual(offers(document(3, entry(Status.Rejected, Delivery.RateLimited)), true), [Reject, Approve]);
  assert.deepEqual(offers(document(3), true, view(3, { history: [entry(Status.Received), entry(Status.Rejected, Delivery.Failed)] })), [Reject, Approve]);
  assert.deepEqual(offers(document(2, entry(Status.Accepted, Delivery.Failed)), true), [Approve, Reject]);
  // It was told, nobody wanted to tell it, or Peppol does not reach the supplier.
  assert.deepEqual(offers(document(3, entry(Status.Rejected, Delivery.NotSupported)), true), [Approve]);
  assert.deepEqual(offers(document(2, entry(Status.Accepted, Delivery.NotSupported)), true), [Reject]);
  assert.deepEqual(offers(document(3, entry(Status.Rejected)), true), [Approve]);
  assert.deepEqual(offers(document(3), true, view(3)), [Approve]);
  assert.deepEqual(offers(document(3, entry(Status.Rejected, Delivery.NotPeppol)), true), [Approve]);
  // One that failed on iPoštár’s website is not ours.
  assert.deepEqual(offers(document(3, entry(Status.Rejected, Delivery.Failed, { from_postman: true })), true), [Approve]);
});

test("a decision kept only here can be told once iPoštár shows the document again", () => {
  const kept = (approval: 2 | 3) => entry(approval === 2 ? Status.Accepted : Status.Rejected, Delivery.NotFound,
    { saved_decision: { approval, decided_at: "2026-12-01T10:00:00Z", decided_by: "Anna", note: "" } });
  assert.deepEqual(offers(document(3, kept(3)), true, view(3, { history: [kept(3)] })), [Reject, Approve]);
  assert.deepEqual(offers(document(2, kept(2)), true, view(2, { state: View.LimitedHistory, history: [kept(2)] })), [Approve, Reject]);
  // Until iPoštár was asked, and as long as it does not have the document, nobody can be told.
  for (const changes of [undefined, { state: View.Offline, allowed: [], can_decide: false }, { state: View.NotFound, allowed: [] }]) {
    assert.deepEqual(offers(document(3, kept(3)), true, changes && view(3, { ...changes, history: [kept(3)] })), [Approve]);
  }
  // iPoštár deleted the content and keeps only the row, so the server allows no message any more.
  assert.deepEqual(offers(document(3, kept(3)), true, view(3, { allowed: [], history: [kept(3)] }), true), [Approve]);
  // The supplier knows it, or only the other decision was kept here.
  assert.deepEqual(offers(document(3, kept(3)), true, view(3, { allowed: [], history: [entry(Status.Rejected), kept(3)] })), [Approve]);
  assert.deepEqual(offers(document(3, kept(2)), true, view(3, { history: [kept(2)] })), [Approve]);
});

test("a document iPoštár does not have any more is decided only here", () => {
  const gone = (approval: 0 | 1 | 2 | 3, changes: Partial<Answers> = {}) => view(approval, { state: View.NotFound, allowed: [], can_decide: true, ...changes });
  assert.deepEqual(offers(document(1), true, gone(1)), [Approve, Reject]);
  assert.deepEqual([offers(document(1), true, gone(2), true), offers(document(1), true, gone(3))], [[Reject], [Approve]]);
  // Also at an account without approvals, where only a message could decide until now.
  assert.deepEqual(offers(document(0), true, gone(0)), [Approve, Reject]);
  const quiet = { answer: { status: Status.Accepted, reason_code: null, reason: "" }, notifySupplier: false, approvalNote: "" };
  assert.ok(permits(gone(1), quiet) && !permits(gone(1), { ...quiet, notifySupplier: true }) && !permits(gone(1, { can_decide: false }), quiet));
  // The decision kept here is no message that failed.
  const kept = entry(Status.Rejected, Delivery.NotFound, { saved_decision: { approval: 3, decided_at: "", decided_by: "Anna", note: "" } });
  assert.deepEqual(offers(document(3, kept), true), [Approve]);
});

test("without the right or without a postman that takes answers there is no button", () => {
  assert.deepEqual(offers(document(1), false), []);
  assert.deepEqual(offers(receipt({ answer_summary: null }), true), []);
});

test("what the supplier can not be told any more is not offered", () => {
  // Everything was said, only the decision can change.
  assert.deepEqual(offers(document(2, entry(Status.Paid)), true), [Reject]);
  assert.deepEqual(offers(document(0, entry(Status.Rejected)), true), []);
  assert.deepEqual(offers(document(1, entry(Status.Disputed)), true), [Approve, Reject]);
  // One that never left does not count.
  assert.deepEqual(offers(document(1, entry(Status.Rejected, Delivery.Failed)), true), [Approve, Reject]);
});

test("a message whose end is not known holds every button until somebody finds out", () => {
  assert.deepEqual(offers(document(1, entry(Status.Accepted, Delivery.Unknown)), true), []);
  assert.deepEqual(offers(document(1), true, view(1, { allowed: [], can_decide: false, can_resolve: true })), []);
});

test("a document that did not come through Peppol can be decided but nobody is told", () => {
  const paper = document(1, null, { sender_participant_id: "" });
  assert.deepEqual(offers(paper, true), [Approve, Reject]);
  assert.deepEqual(offers(document(2, entry(Status.Accepted, Delivery.NotPeppol)), true), [Reject]);
  assert.deepEqual(offers(document(0, null, { sender_participant_id: "" }), true), []);
  // A supplier who takes no answers now may take them later.
  assert.ok(cameThroughPeppol(document(1, entry(Status.Received, Delivery.NotSupported))));
});

test("the state read at the postman counts more than our summary, unless it could not be read", () => {
  assert.deepEqual(offers(document(1), true, view(2, { allowed: [Status.Paid] })), [Reject]);
  assert.deepEqual(offers(document(1), true, view(1, { state: View.Offline, allowed: [], can_decide: false })), [Approve, Reject]);
  const quiet = { answer: { status: Status.Accepted, reason_code: null, reason: "" }, notifySupplier: false, approvalNote: "" };
  assert.ok(permits(view(1), quiet) && !permits(undefined, quiet) && !permits(view(1, { state: View.Offline }), quiet) && !permits(view(1, { can_decide: false }), quiet));
  assert.ok(!permits(view(1, { allowed: [] }), { ...quiet, notifySupplier: true }));
});

test("a part of a payment may follow another one", () => {
  const part = entry(Status.Paid, Delivery.Sent, { answer: { status: Status.Paid, reason_code: Reason.PartialPayment, reason: "Half" } });
  assert.ok(maySend(document(2, part), undefined, Status.Paid) && !maySend(document(2, part), undefined, Status.Accepted));
  assert.ok(!maySend(document(2, entry(Status.Paid)), undefined, Status.Paid));
});

test("accounts are written in fours so that two of them can be compared", () => {
  assert.equal(ibanInFours("sk3112000000198742637541"), "SK31 1200 0000 1987 4263 7541");
});
