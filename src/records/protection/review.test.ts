import test from "node:test";
import assert from "node:assert/strict";
import { Cause, Outcome, matchesCode } from "./model.ts";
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
