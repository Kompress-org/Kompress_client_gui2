import test from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { ReceivedDocument } from "../api";
import { checklist, receipt } from "../received/testDocument.ts";
import type { Answers, Entry } from "./model";

const { Delivery, Reason, Status, View } = loadSource("modules/einvoicing/answers/model") as typeof import("./model");
const { Act, cameThroughPeppol, mayApproveAgain, maySend, offers } = loadSource("modules/einvoicing/answers/offers") as typeof import("./offers");
const { ibanInFours } = loadSource("modules/einvoicing/answers/InvoiceFacts") as typeof import("./InvoiceFacts");

const entry = (status: Entry["answer"]["status"], delivery: Entry["delivery"] = Delivery.Sent, changes: Partial<Entry> = {}): Entry => ({
  answer: { status, reason_code: null, reason: "" }, created_at: "2026-12-01T10:00:00Z", delivery, saved_decision: null, resolution: null,
  retry_after_seconds: null, from_postman: false, decision_only: false, ...changes,
});
const { Approve, Reject } = Act;
/** `decision` is ours. What the postman thinks about the document does not matter. */
const document = (decision?: 2 | 3, latest: Entry | null = null, changes: Partial<ReceivedDocument> = {}) =>
  receipt({ checklist: checklist(0, 4, decision), answer_summary: { environment: 2, latest, answer_by: "" }, ...changes });
const view = (changes: Partial<Answers> = {}): Answers => ({
  allowed: Object.values(Status), can_decide: true, answer_token: "r", state: View.Current, history_read: 1, can_resolve: false, problem: null,
  decision: { approval: 1, decided_at: "", decided_by: "", note: "" }, summary: { environment: 2, latest: null, answer_by: "" }, history: [], ...changes,
});

test("a document offers the buttons of our own decision in their order", () => {
  for (const provider_approval of [0, 1, 2, 3] as const) {
    assert.deepEqual(offers(document(undefined, null, { provider_approval })), [Approve, Reject]);
    assert.deepEqual(offers(document(2, null, { provider_approval })), [Reject]);
    assert.deepEqual(offers(document(3, null, { provider_approval })), [Approve]);
  }
});

test("a message that never went out can be sent again, as long as its decision counts", () => {
  for (const delivery of [Delivery.NotSent, Delivery.NotFound]) {
    const rejected = entry(Status.Rejected, delivery);
    for (const known of [undefined, view({ history: [rejected], summary: { environment: 2, latest: rejected, answer_by: "" } })]) {
      assert.deepEqual(offers(document(3, rejected), known), [Reject, Approve]);
      assert.deepEqual(offers(document(2, rejected), known), [Reject]);
    }
  }
});

test("what changed since the approval can be approved again, also an account that nobody verified", () => {
  const changed = (decision?: 2 | 3) => document(decision, null, { checklist: checklist(4, 4, decision, { changed_since_decision: true }) }), account = { ibans: ["SK31"] };
  assert.deepEqual([mayApproveAgain(changed(2), null), mayApproveAgain(document(2), account), mayApproveAgain(document(2), null)], [true, true, false]);
  assert.deepEqual([mayApproveAgain(changed(3), account), mayApproveAgain(document(), account)], [false, false]);
  assert.deepEqual([offers(document(2), undefined, false, true), offers(document(3))], [[Approve, Reject], [Approve]]);
});

test("nothing at the postman can take the decision away", () => {
  const states: Partial<Answers>[] = [{ state: View.Offline, allowed: [], can_decide: false }, { state: View.NotFound, allowed: [] }, { state: View.Unauthorized, allowed: [], can_decide: false },
    { allowed: [], can_decide: false, can_resolve: true, history: [entry(Status.Accepted, Delivery.Unknown)] }];
  for (const changes of states) {
    assert.deepEqual(offers(document(), view(changes)), [Approve, Reject]);
    assert.deepEqual([offers(document(2), view(changes)), offers(document(3), view(changes))], [[Reject], [Approve]]);
  }
  // Nor can a postman that takes no answers, a document from elsewhere or a message whose end is not known.
  for (const changes of [{ answer_summary: null }, { sender_participant_id: "" }]) assert.deepEqual(offers(document(undefined, null, changes)), [Approve, Reject]);
  assert.deepEqual(offers(document(undefined, entry(Status.Accepted, Delivery.Unknown))), [Approve, Reject]);
});

test("a decision the sender has to hear about can be told, also when it was made without a word", () => {
  assert.deepEqual([offers(document(2), undefined, true), offers(document(3), view(), true)], [[Approve, Reject], [Reject, Approve]]);
  // They know it already, or a message can not reach them.
  assert.deepEqual(offers(document(2, entry(Status.Accepted)), undefined, true), [Reject]);
  assert.deepEqual(offers(document(2), view({ allowed: [Status.Paid] }), true), [Reject]);
  assert.deepEqual(offers(document(3, null, { sender_participant_id: "" }), undefined, true), [Approve]);
  assert.deepEqual(offers(document(3), view({ state: View.NotFound, allowed: [] }), true), [Approve]);
});

test("a decision whose message failed can be told again, one nobody wanted to tell is left alone", () => {
  assert.deepEqual(offers(document(3, entry(Status.Rejected, Delivery.RateLimited))), [Reject, Approve]);
  assert.deepEqual(offers(document(3), view({ history: [entry(Status.Received), entry(Status.Rejected, Delivery.Failed)] })), [Reject, Approve]);
  assert.deepEqual(offers(document(2, entry(Status.Accepted, Delivery.Failed))), [Approve, Reject]);
  assert.deepEqual(offers(document(3, entry(Status.Rejected, Delivery.NotSupported))), [Approve]);
  assert.deepEqual(offers(document(3, entry(Status.Rejected))), [Approve]);
  // One that failed on iPoštár’s website is not ours.
  assert.deepEqual(offers(document(3, entry(Status.Rejected, Delivery.Failed, { from_postman: true }))), [Approve]);
  // Every decision has its own entry, which was never meant to go out.
  const saved = (approval: 2 | 3) => entry(approval === 2 ? Status.Accepted : Status.Rejected, Delivery.NotSent, { decision_only: true,
    saved_decision: { approval, decided_at: "2026-12-01T10:00:00Z", decided_by: "Anna", note: "" } });
  assert.deepEqual([offers(document(2), view({ history: [saved(2)] })), offers(document(3), view({ history: [saved(3)] }))], [[Reject], [Approve]]);
  // It does not hide a message that failed before it.
  assert.deepEqual(offers(document(2), view({ history: [entry(Status.Accepted, Delivery.Failed), saved(2)] })), [Approve, Reject]);
});

test("an older decision kept only here can be told once iPoštár shows the document again", () => {
  const kept = entry(Status.Rejected, Delivery.NotFound, { saved_decision: { approval: 3, decided_at: "2026-12-01T10:00:00Z", decided_by: "Anna", note: "" } });
  assert.deepEqual(offers(document(3, kept), view({ history: [kept] })), [Reject, Approve]);
  assert.deepEqual(offers(document(3, kept)), [Approve]);
  assert.deepEqual(offers(document(3, kept), view({ state: View.NotFound, allowed: [], history: [kept] })), [Approve]);
});

test("a document that did not come through Peppol can not be answered, a supplier who takes no answers may take them later", () => {
  assert.ok(!cameThroughPeppol(document(undefined, null, { sender_participant_id: "" })) && !cameThroughPeppol(document(undefined, entry(Status.Accepted, Delivery.NotPeppol))));
  assert.ok(cameThroughPeppol(document(undefined, entry(Status.Received, Delivery.NotSupported))));
});

test("a part of a payment may follow another one", () => {
  const part = entry(Status.Paid, Delivery.Sent, { answer: { status: Status.Paid, reason_code: Reason.PartialPayment, reason: "Half" } });
  assert.ok(maySend(document(2, part), undefined, Status.Paid) && !maySend(document(2, part), undefined, Status.Accepted));
  assert.ok(!maySend(document(2, entry(Status.Paid)), undefined, Status.Paid));
});

test("accounts are written in fours so that two of them can be compared", () => {
  assert.equal(ibanInFours("sk3112000000198742637541"), "SK31 1200 0000 1987 4263 7541");
});
