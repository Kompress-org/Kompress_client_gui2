import test from "node:test";
import assert from "node:assert/strict";
import { Cause, Outcome, applies, matchesCode, type Intent } from "./model.ts";
import { reviewProtection } from "./review.ts";
import { line, order, reason, status, unlock } from "./fixtures.ts";

const prompt = { record: line, intent: { kind: "update" as const, columns: ["price"] } };
const confirmation = { challenge: "a", code: "3NZB" };

test("the dialog accepts exactly four characters ignoring case", () => {
  assert.ok(matchesCode("3nZb", confirmation));
  for (const value of ["3nZ", "3nzb ", "3NZ2", "3nzb5", ""]) assert.ok(!matchesCode(value, confirmation));
  assert.ok(!matchesCode("3NZB", null));
});

test("the strictest applicable reason decides between unlocking, resolving and final protection", async () => {
  for (const outcome of [Outcome.Unlock, Outcome.ResolveFirst, Outcome.Final]) {
    const result = await reviewProtection(prompt, {
      status: async () => status(),
      review: async () => ({ reasons: [reason({ outcome: Outcome.Final, columns: ["other"] }), reason({ outcome }), reason()], confirmation }),
    });
    assert.equal(result.outcome, outcome);
  }
});

test("an issued line leads to the readable original invoice in its own year", async () => {
  const invoice = { ...order, profile: "2024", table: "Invoices" };
  const result = await reviewProtection(prompt, {
    status: async () => status(),
    review: async record => ({ reasons: [reason({ cause: Cause.InvoiceIssued, outcome: Outcome.CreateCopy,
      source: record === line ? invoice : null })], confirmation }),
  });
  assert.equal(result.record, invoice);
  assert.equal(result.outcome, Outcome.CreateCopy);
});

test("a stale code gets a fresh review and another person's unlock offers no code", async () => {
  let calls = 0;
  const result = await reviewProtection(prompt, {
    status: async () => status({ unlock: calls ? { ...unlock, byYou: false } : null }),
    review: async () => { calls++; throw { kind: "protection-stale" }; },
  });
  assert.equal(calls, 1);
  assert.equal(result.other?.unlockedBy, "Marta");
  assert.equal(result.review.confirmation, null);
});

test("a refused line shows its own reason and not a match of the record that the refusal names", async () => {
  const match = reason({ cause: Cause.BankMatch, outcome: Outcome.ResolveFirst, columns: ["paid"], coversLines: false });
  const reviewed: string[] = [];
  const api = (own: typeof match[]) => ({
    status: async () => status(),
    review: async (record: typeof line) => {
      reviewed.push(record.table);
      return { reasons: record.table === line.table ? own : [match, reason()], confirmation };
    },
  });
  const refused = { ...prompt, refused: true, owner: order };
  assert.equal((await reviewProtection(refused, api([match, reason({ owner: order })]))).outcome, Outcome.Unlock);
  assert.deepEqual(reviewed, [line.table]);
  const moved = await reviewProtection(refused, api([]));
  assert.deepEqual(moved.record, order);
  assert.equal(moved.outcome, Outcome.Unlock);
});

test("a refused save shows the lock of a calculated column", async () => {
  const result = await reviewProtection({ ...prompt, refused: true }, {
    status: async () => status(),
    review: async () => ({ reasons: [reason({ columns: ["total"] })], confirmation }),
  });
  assert.equal(result.outcome, Outcome.Unlock);
});

test("a lock that names no field asks for nothing and still opens after a refused line", async () => {
  const issued = reason({ cause: Cause.ConnectedDocumentIssued, columns: [], coversLines: false });
  const intents: Intent[] = [{ kind: "insert" }, { kind: "delete" }, { kind: "update", columns: ["note"] }];
  for (const intent of intents) assert.equal(applies(issued, intent), false);
  const result = await reviewProtection({ record: order, intent: { kind: "insert" }, refused: true }, {
    status: async () => status(),
    review: async () => ({ reasons: [issued], confirmation }),
  });
  assert.equal(result.outcome, Outcome.Unlock);
});

test("an inaccessible original never becomes an invoice copy target", async () => {
  const result = await reviewProtection(prompt, {
    status: async () => status({ inherited: true }),
    review: async () => ({ reasons: [reason({ cause: Cause.InvoiceIssued, outcome: Outcome.CreateCopy })], confirmation }),
  });
  assert.equal(result.hiddenInvoice, true);
});

test("a new line gets only the reasons that the server marked for lines", async () => {
  const result = await reviewProtection({ record: order, intent: { kind: "insert" } }, {
    status: async () => status(),
    review: async () => ({ reasons: [reason({ outcome: Outcome.Final, coversLines: false }),
      reason({ cause: Cause.SalesDocument, columns: ["state"] })], confirmation }),
  });
  assert.equal(result.outcome, Outcome.Unlock);
  assert.equal(result.reasons.length, 1);
});
