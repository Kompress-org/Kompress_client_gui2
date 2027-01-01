import assert from "node:assert/strict";
import test from "node:test";
import type { TableDeletionPlan, TableDeletionReview } from "../api.ts";
import { deleteReviewedTable } from "./tableDeletion.ts";

const reviewed: TableDeletionPlan = {
  tableId: "9007199254740993", reviewToken: "reviewed", blockers: [],
  removals: [{ kind: "script", column: "Total", description: "" }],
};
const unexpected = async (): Promise<never> => assert.fail("Nothing is read again after a deletion");

test("the deletion carries the table and the review that were confirmed", async () => {
  const sent: unknown[] = [];
  const outcome = await deleteReviewedTable("y2026", "Orders", reviewed, {
    deleteTable: async (...args) => { sent.push(args); return { success: true, message: "" }; },
    getTableDeletionPlan: unexpected,
  });
  assert.deepEqual(outcome, { kind: "deleted" });
  // Neighbouring IDs are one number in JavaScript, so this one must still be text.
  assert.deepEqual(sent, [["y2026", "Orders", { tableId: "9007199254740993", reviewToken: "reviewed" }]]);
});

test("a changed script or a table recreated under the same name asks for another review", async () => {
  const stale = JSON.stringify({ kind: "grpc", code: 10, reason: null, message: "changed" });
  for (const next of [
    { ...reviewed, reviewToken: "with the new script", removals: [...reviewed.removals, { kind: "script" as const, column: "Tax", description: "" }] },
    { ...reviewed, tableId: "9007199254740994", reviewToken: "another table" },
  ]) {
    const reviews: TableDeletionReview[] = [];
    const outcome = await deleteReviewedTable("y2026", "Orders", reviewed, {
      deleteTable: async (_profile, _table, review) => { reviews.push(review); throw stale; },
      getTableDeletionPlan: async () => next,
    });
    assert.deepEqual(outcome, { kind: "refused", error: stale, plan: next });
    // The new plan is shown. It is never confirmed on the person's behalf.
    assert.deepEqual(reviews, [{ tableId: reviewed.tableId, reviewToken: reviewed.reviewToken }]);
  }
});

test("the refusal stays visible when the next plan cannot be read", async () => {
  const gone = new Error("table not found");
  const outcome = await deleteReviewedTable("y2026", "Orders", reviewed, {
    deleteTable: async () => ({ success: false, message: "refused" }),
    getTableDeletionPlan: async () => { throw gone; },
  });
  assert.deepEqual(outcome, { kind: "refused", error: "refused", plan: null, planError: gone });
});
