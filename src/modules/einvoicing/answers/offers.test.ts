import test from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { ReceivedDocument } from "../api";
import { providerWarning, receipt } from "../received/testDocument.ts";
import type { Answers, Entry } from "./model";

const { Delivery, Reason, Status, View } = loadSource("modules/einvoicing/answers/model") as typeof import("./model");
const { Act, cameThroughPeppol, maySend, offers, permits } = loadSource("modules/einvoicing/answers/offers") as typeof import("./offers");
const { accountChange } = loadSource("modules/einvoicing/answers/accounts") as typeof import("./accounts");
const { ibanInFours } = loadSource("modules/einvoicing/answers/InvoiceFacts") as typeof import("./InvoiceFacts");
const { einvoicingApi } = loadSource("modules/einvoicing/api") as typeof import("../api");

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

const OLD = "SK02 1200 0000 0098 7654 5671";
const NEW = "SK3112000000198742637541";
const earlier = (id: string, ibans: string[], changes: Partial<ReceivedDocument> = {}) =>
  receipt({ id, ibans, document_id: `INV-${id}`, issue_date: "2026-11-01", provider_approval: 2, ...changes });

test("the account until now comes from the newest invoice of the same supplier nobody had doubts about", async t => {
  const asked: string[][] = [];
  let pages: ReceivedDocument[][] = [];
  t.mock.method(einvoicingApi, "einvoicingReceived", async (query: { text: string; channel: string; before_id: string }) => {
    asked.push([query.text, query.channel, query.before_id]);
    const documents = pages.shift() ?? [];
    return { documents, next_before_id: pages.length ? documents.at(-1)!.id : "0", problem: null, counts: null };
  });
  const change = (documents: ReceivedDocument[][], item = receipt({ id: "90" })) => { pages = documents; asked.length = 0; return accountChange("global", item); };
  const warned = receipt({ id: "90", warnings: [providerWarning(1, "…5671, …7541")] });

  const found = { ibans: [NEW], before: { ibans: [OLD], number: "INV-5", date: "2026-11-01" } };
  // Ours differ, although the postman has said nothing yet.
  assert.deepEqual(await change([[earlier("5", [OLD])]]), found);
  assert.deepEqual(asked, [["senderId", "", "90"]]);
  assert.equal(await change([[earlier("5", ["sk31 1200 0000 1987 4263 7541"])]]), null);
  // These prove nothing about the account.
  const doubtful = [earlier("9", [OLD], { provider_approval: 3 }), earlier("8", [OLD], { provider_approval: 1 }), earlier("7", [OLD], { provider_approval: 0, warnings: [providerWarning(1)] }),
    earlier("6", [OLD], { sender_participant_id: "other" }), earlier("5", [OLD], { supplier_name: "Southwind" }), earlier("4", []),
    // On a document we issued for the supplier the account is ours.
    earlier("3", [OLD], { kind: 3 })];
  assert.equal(await change([doubtful]), null);
  assert.deepEqual(await change([doubtful], warned), { ibans: [NEW] });
  // A changed account that somebody approved is the known one from then on.
  assert.equal(await change([[earlier("9", [NEW], { warnings: [providerWarning(1)] }), earlier("5", [OLD])]]), null);
  // The postman may mean an older one, also on the next page.
  assert.deepEqual(await change([[earlier("9", [NEW])], [earlier("5", [OLD])]], warned), found);
  assert.deepEqual(asked.map(([, , before]) => before), ["90", "9"]);
  // The same supplier written in another way.
  const written = (supplier_name: string) => change([[earlier("5", [OLD], { supplier_name })]], receipt({ id: "90", supplier_name: "Železiarne, s. r. o." }));
  assert.deepEqual([(await written("ZELEZIARNE s.r.o."))?.before?.number, await written("Železiarne Plus s.r.o.")], ["INV-5", null]);
  // Nothing is asked where nothing can be found.
  assert.equal(await change([], receipt({ kind: 3, warnings: warned.warnings })), null);
  assert.equal(await change([], receipt({ ibans: [] })), null);
  assert.deepEqual(asked, []);
});

test("at an account without approvals one doubtful invoice does not vouch for the next one", async t => {
  let documents: ReceivedDocument[] = [];
  t.mock.method(einvoicingApi, "einvoicingReceived", async () => ({ documents, next_before_id: "0", problem: null, counts: null }));
  const inbox = (id: string, ibans: string[], changes: Partial<ReceivedDocument> = {}) => earlier(id, ibans, { provider_approval: 0, ...changes });
  const change = (rows: ReceivedDocument[]) => { documents = rows; return accountChange("global", receipt({ id: "90", provider_approval: 0 })); };
  const old = { ibans: [OLD], number: "INV-5", date: "2026-11-01" }, since = { number: "INV-8", date: "2026-12-10" };
  // The page says since when the new account is used, also when the postman warned of it only then.
  for (const warnings of [[], [providerWarning(1)]]) {
    assert.deepEqual(await change([inbox("9", [NEW]), inbox("8", [NEW], { issue_date: "2026-12-10", warnings }), inbox("5", [OLD])]), { ibans: [NEW], before: old, since });
  }
  // An account nobody ever changed is all right, and so is one somebody accepted.
  assert.equal(await change([inbox("9", [NEW]), inbox("8", [NEW])]), null);
  const accepted = { environment: 2, latest: entry(Status.Accepted), answer_by: "" } as const;
  assert.equal(await change([inbox("9", [NEW], { answer_summary: accepted }), inbox("5", [OLD])]), null);
  assert.equal(await change([inbox("9", [NEW], { provider_approval: 2 }), inbox("5", [OLD])]), null);
});

test("accounts are written in fours so that two of them can be compared", () => {
  assert.equal(ibanInFours("sk3112000000198742637541"), "SK31 1200 0000 1987 4263 7541");
});
