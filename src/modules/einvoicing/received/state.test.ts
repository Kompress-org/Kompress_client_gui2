import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../../shared/test/loadSource.ts";
import { checklist, providerWarning, receipt, similarWarning } from "./testDocument.ts";

const { hasPdf, invoiceRoute, isApproved, isOverdue, isRejected, labels, rowState, withoutCode } = loadSource("modules/einvoicing/received/state") as typeof import("./state");
const rejection = { kind: { RejectedDocument: {} } };
const state = (changes: Parameters<typeof receipt>[0], year = "2026") => rowState(receipt(changes), year);

test("a row says how far the document is and a decision of a person comes first", () => {
  assert.deepEqual(state({ checklist: checklist(3, 5) }), { kind: "open", done: 3, total: 5 });
  assert.deepEqual(state({ checklist: checklist(0, 5) }), { kind: "open", done: 0, total: 5 });
  assert.deepEqual(state({ checklist: checklist(5, 5) }), { kind: "ready", linked: true });
  // No table can link to it, so only the decision is left.
  assert.deepEqual(state({ checklist: checklist(0, 0) }), { kind: "ready", linked: false });
  assert.deepEqual(state({ checklist: checklist(1, 5, 2) }), { kind: "approved", changed: false });
  assert.deepEqual(state({ checklist: checklist(4, 5, 2, { changed_since_decision: true }) }), { kind: "approved", changed: true });
  assert.deepEqual(state({ checklist: checklist(5, 5, 3) }), { kind: "rejected", changed: false });
});

test("a document that did not arrive whole can still be decided and then is no problem any more", () => {
  for (const problem of [{ not_fetched: true }, { settled: false }, { import_error: "Unknown currency" }, { record_id: null }]) {
    assert.deepEqual(state({ ...problem, checklist: checklist(0, 0) }), { kind: "problem" });
    assert.equal(state({ ...problem, checklist: checklist(0, 0, 2) }).kind, "approved");
    assert.equal(state({ ...problem, checklist: checklist(0, 0, 3) }).kind, "rejected");
  }
});

test("without a year nothing is claimed about the tables, a decision is still told", () => {
  assert.deepEqual(state({ checklist: checklist(0, 0) }, ""), { kind: "received" });
  assert.equal(state({ checklist: checklist(0, 0, 2) }, "").kind, "approved");
});

test("only our own decision counts, whatever the postman says", () => {
  const waiting = receipt({ provider_approval: 1, checklist: checklist(4, 4, 2, {}) });
  assert.ok(isApproved(waiting) && !isRejected(waiting));
  const elsewhere = receipt({ provider_approval: 3, warnings: [rejection] });
  assert.ok(!isApproved(elsewhere) && !isRejected(elsewhere));
});

test("an invoice is overdue from the day after its due date until somebody decides", () => {
  const overdue = (changes: Parameters<typeof receipt>[0], today = "2027-01-01") => isOverdue(receipt({ due_date: "2026-12-28", ...changes }), today);
  assert.ok(!overdue({}, "2026-12-28") && overdue({}, "2026-12-29") && overdue({ kind: 3 }));
  assert.ok(!overdue({ due_date: "" }) && !overdue({ kind: 2 }), "a credit note is not paid");
  assert.ok(!overdue({ checklist: checklist(4, 4, 2) }) && !overdue({ checklist: checklist(0, 4, 3) }));
  assert.ok(overdue({ checklist: checklist(4, 4) }), "linked is not decided");
});

test("labels put the changed IBAN first, join the same ones and leave the rejection to the state", () => {
  const item = receipt({ warnings: [providerWarning(2), similarWarning, similarWarning, rejection, providerWarning(3), providerWarning(1)] });
  assert.deepEqual(labels(item).map(({ label, warnings }) => [label, warnings.length]),
    [["iban", 1], ["sender", 1], ["similar", 2], ["supplier", 1]]);
  // Any other note of the postman is read on the page.
  assert.deepEqual(labels(receipt({ warnings: [rejection, providerWarning(0, "Reference")] })), []);
});

test("a PDF is offered while it is kept or on its way", () => {
  const pdf = (state: 1 | 2 | 3) => hasPdf(receipt({ copies: [{ kind: 1, state }, { kind: 2, state: 1 }] }));
  assert.deepEqual([pdf(1), pdf(2), pdf(3), hasPdf(receipt({ copies: [{ kind: 2, state: 1 }] }))], [true, true, false, false]);
});

test("the page of an invoice gets the postman and the document whatever the postman is called", () => {
  const [path, query] = invoiceRoute({ channel: "Môj & iný?", id: "7" }).split("?");
  assert.equal(path, "/einvoicing/received");
  assert.deepEqual(Object.fromEntries(new URLSearchParams(query)), { channel: "Môj & iný?", id: "7" });
});

test("only the technical code is taken out of a sentence", () => {
  assert.deepEqual(withoutCode("Poštár to neprijal (HTTP 409). U vás platí."), { text: "Poštár to neprijal. U vás platí.", code: "HTTP 409" });
  assert.deepEqual(withoutCode("Not taken (HTTP 422: no (more) changes). It counts."), { text: "Not taken. It counts.", code: "HTTP 422: no (more) changes" });
  for (const sentence of ["", "The document (E-554) is gone.", "Enter a valid HTTP address."]) assert.deepEqual(withoutCode(sentence), { text: sentence, code: "" });
});
