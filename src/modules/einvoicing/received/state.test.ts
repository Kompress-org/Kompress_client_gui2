import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { SourceReview } from "../../connect_tables/review/useSourceReviews";
import type { SourceState } from "../../connect_tables/review/sourceState";
import { providerWarning, receipt, similarWarning } from "./testDocument.ts";

const { importRoute, isImported, isOverdue, labels, pdfAccess, rowState, takenOf, waitsForApproval } = loadSource("modules/einvoicing/received/state") as typeof import("./state");
const { ProviderCapability, emptyChannel } = loadSource("modules/einvoicing/postman/model") as typeof import("../postman/model");

const connection = (name: string): SourceReview["connection"] => ({
  profile: "2026", name, revision: 1, source: { id: 2, name: "received_invoices", global: true }, conditions: [], groups: [], year_dates: [],
});
const review = (name: string, state?: SourceState | { kind: "unavailable" }): SourceReview =>
  ({ connection: connection(name), states: new Map(state ? [["98767", state]] : []) });
const rejection = { kind: { RejectedDocument: {} } };

test("a row shows one state and a more pressing one comes first", () => {
  const approved = receipt({ provider_approval: 2 });
  const state = (item = approved, taken?: SourceState | { kind: "unavailable" }) => rowState(item, takenOf(item, taken ? [review("Purchases", taken)] : []));
  assert.deepEqual(state(receipt({ not_fetched: true, provider_approval: 3 })), { kind: "problem" });
  assert.deepEqual(state(receipt({ settled: false })), { kind: "problem" });
  assert.deepEqual(state(receipt({ import_error: "No table", record_id: null })), { kind: "problem" });
  assert.deepEqual(state(receipt({ provider_approval: 3 }), { kind: "waiting" }), { kind: "rejected" });
  assert.deepEqual(state(receipt({ provider_approval: 1, warnings: [rejection] })), { kind: "rejected" });
  assert.deepEqual(state(receipt(), { kind: "done", records: [] }), { kind: "approve" });
  assert.deepEqual(state(approved, { kind: "waiting" }), { kind: "import", year: "" });
  assert.deepEqual(state(approved, { kind: "waiting", year: "2027" }), { kind: "import", year: "2027" });
  assert.deepEqual(state(approved, { kind: "partial", part: 2, total: 4, records: [] }), { kind: "partial", part: 2, total: 4 });
  assert.deepEqual(state(approved, { kind: "done", records: [] }), { kind: "imported", year: "" });
  assert.deepEqual(state(approved, { kind: "takenBy", year: "2025" }), { kind: "imported", year: "2025" });
});

test("without a connection, or when its answer is missing, nothing is claimed about the import", () => {
  const approved = receipt({ provider_approval: 2 });
  assert.deepEqual(rowState(approved), { kind: "approved" });
  assert.deepEqual(rowState(receipt({ provider_approval: 0 })), { kind: "received" });
  assert.equal(takenOf(approved, [review("Purchases", { kind: "unavailable" }), review("Services")]), undefined);
  assert.equal(takenOf(receipt({ record_id: null }), [review("Purchases", { kind: "waiting" })]), undefined);
});

test("a rejection that went out counts also when the document has no record to mark", () => {
  const answered = (status: 5 | 6, delivery: 1 | 2 | 3 | 4 | 5 | 6 | 9, provider_approval: 0 | 1 | 2 = 1) => receipt({ provider_approval, record_id: null, answer_summary: { environment: 2, answer_by: "", latest: {
    answer: { status, reason_code: 7, reason: "Too much" }, created_at: "2026-12-26T10:00:00Z", delivery, saved_decision: null, resolution: null, retry_after_seconds: null, from_postman: false } } });
  for (const delivery of [1, 2, 3] as const) assert.deepEqual(rowState(answered(5, delivery, 0)), { kind: "rejected" });
  // Nobody could deliver it. Without approvals it is still the only decision there is.
  for (const delivery of [5, 6] as const) assert.deepEqual([rowState(answered(5, delivery, 0)).kind, rowState(answered(5, delivery)).kind], ["rejected", "approve"]);
  for (const other of [answered(5, 4, 0), answered(5, 9, 0), answered(6, 1, 0)]) assert.equal(rowState(other).kind, "received");
  assert.ok(!isOverdue({ ...answered(5, 1, 0), due_date: "2026-12-01" }, "2026-12-28", false));
});

test("a connection that still waits for the document speaks before one that has it", () => {
  const item = receipt();
  const done = { kind: "done", records: [] } as const;
  assert.equal(takenOf(item, [review("Purchases", done), review("Credit notes", { kind: "waiting" })])!.connection.name, "Credit notes");
  assert.equal(takenOf(item, [review("Purchases"), review("Services", done)])!.connection.name, "Services");
});

test("only an undecided document that arrived whole waits for approval", () => {
  assert.ok(waitsForApproval(receipt()));
  for (const item of [receipt({ provider_approval: 0 }), receipt({ provider_approval: 2 }), receipt({ provider_approval: 3 }),
    receipt({ not_fetched: true }), receipt({ warnings: [rejection] })]) assert.ok(!waitsForApproval(item));
});

test("an invoice is overdue from the day after its due date", () => {
  const overdue = (item: ReturnType<typeof receipt>, today: string) => isOverdue(item, today, false);
  const item = receipt({ due_date: "2026-12-28" });
  assert.ok(!overdue(item, "2026-12-28"));
  assert.ok(overdue(item, "2026-12-29"));
  assert.ok(overdue({ ...item, kind: 3 }, "2027-01-01"));
  assert.ok(!overdue(receipt({ due_date: "" }), "2027-01-01"));
  assert.ok(!overdue({ ...item, kind: 2 }, "2027-01-01"), "a credit note is not paid");
  assert.ok(!overdue({ ...item, provider_approval: 3 }, "2027-01-01"), "a rejected invoice is not paid");
});

test("an imported invoice is never called overdue, because its payment is followed in the own tables", () => {
  const item = receipt({ due_date: "2026-12-28" });
  const overdue = (state?: SourceState) => isOverdue(item, "2027-01-05", isImported(takenOf(item, state ? [review("Purchases", state)] : [])));
  assert.ok(!overdue({ kind: "done", records: [] }) && !overdue({ kind: "takenBy", year: "2025" }));
  assert.ok(overdue() && overdue({ kind: "waiting" }) && overdue({ kind: "partial", part: 1, total: 2, records: [] }));
});

test("labels put the changed IBAN first, join the same ones and leave the rejection to the state", () => {
  const item = receipt({ warnings: [providerWarning(2), similarWarning, similarWarning, rejection, providerWarning(3), providerWarning(1)] });
  assert.deepEqual(labels(item).map(({ label, warnings }) => [label, warnings.length]),
    [["iban", 1], ["sender", 1], ["similar", 2], ["supplier", 1]]);
  // Any other note of the postman is read on the page.
  assert.deepEqual(labels(receipt({ warnings: [rejection, providerWarning(0, "Reference")] })), []);
});

test("a saved PDF opens without the postman and one that is gone is not asked for", () => {
  const able = { ...emptyChannel("global"), capabilities: [ProviderCapability.Pdf] };
  const pdf = (state: 1 | 2 | 3) => receipt({ copies: [{ kind: 1, state }] });
  assert.equal(pdfAccess(pdf(1)), "saved");
  assert.equal(pdfAccess(pdf(2)), "ask");
  assert.equal(pdfAccess(pdf(3), able), "none");
  assert.equal(pdfAccess(receipt({ copies: [] }), able), "ask");
  assert.equal(pdfAccess(receipt({ copies: [{ kind: 2, state: 1 }] })), "none");
  assert.equal(pdfAccess(receipt({ not_fetched: true }), able), "none");
});

test("the import page gets the postman and the document whatever the postman is called", () => {
  const [path, query] = importRoute({ channel: "Môj & iný?", id: "7" }).split("?");
  assert.equal(path, "/einvoicing/import");
  assert.deepEqual(Object.fromEntries(new URLSearchParams(query)), { channel: "Môj & iný?", id: "7" });
  assert.equal(new URLSearchParams(importRoute({ channel: "One", id: "7" }, "2027").split("?")[1]).get("year"), "2027");
});
