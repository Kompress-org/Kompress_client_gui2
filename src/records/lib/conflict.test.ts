import assert from "node:assert/strict";
import test from "node:test";
import { applyStaleSaveReview, reviewStaleSave } from "./conflict.ts";
import type { FieldDefinition } from "./state.ts";

function field(dataKey: string, options: Partial<FieldDefinition> = {}): FieldDefinition {
  return {
    originalDisplayName: dataKey,
    displayName: dataKey,
    dataKey,
    dataType: "text",
    isLink: false,
    isComputed: false,
    ...options,
  };
}

test("classifies mine-only and server-only changes by dataKey", () => {
  const review = reviewStaleSave({
    fields: [field("mine"), field("server"), field("stable")],
    baselineValues: { mine: "base-a", server: "base-b", stable: "same" },
    mineValues: { mine: "draft-a", server: "base-b", stable: "same" },
    serverValues: { mine: "base-a", server: "fresh-b", stable: "same" },
    latestServerRevision: "8",
  });

  assert.deepEqual(review.fields.map((item) => item.classification), ["mine-only", "server-only", "unchanged"]);
});

test("identical concurrent edits are already resolved", () => {
  const review = reviewStaleSave({
    fields: [field("memo")],
    baselineValues: ["old"],
    mineValues: ["shared"],
    serverValues: ["shared"],
    latestServerRevision: "2",
  });

  assert.equal(review.fields[0].classification, "identical-concurrent");
  assert.deepEqual(review.divergentFields, []);
});

test("divergent edits require an explicit choice", () => {
  const review = reviewStaleSave({
    fields: [field("memo")],
    baselineValues: ["old"],
    mineValues: ["mine"],
    serverValues: ["server"],
    latestServerRevision: "3",
  });

  assert.equal(review.fields[0].classification, "divergent");
  assert.equal(review.fields[0].selectable, true);
  assert.deepEqual(applyStaleSaveReview(review, {}), { ok: false, missingChoices: ["memo"] });
});

test("computed and bookkeeping-owned fields are server-refreshed", () => {
  const fields = [field("computed", { isComputed: true }), field("quantity"), field("owned"), field("display"), field("children")];
  const review = reviewStaleSave({
    fields,
    baselineValues: ["base", "base", "base", "base", "base"],
    mineValues: ["mine", "mine", "mine", "mine", "mine"],
    serverValues: ["server", "server", "server", "server", "server"],
    latestServerRevision: "4",
    quantityLedgerFields: new Set([1]),
    serverOwnedFields: new Set([2]),
    referenceDisplayFields: new Set([3]),
    childReferenceFields: new Set([4]),
  });

  assert.deepEqual(review.fields.map((item) => item.classification), [
    "server-refreshed",
    "server-refreshed",
    "server-refreshed",
    "server-refreshed",
    "server-refreshed",
  ]);
  assert.equal(review.fields.every((item) => !item.selectable), true);
  const applied = applyStaleSaveReview(review, {});
  assert.deepEqual(applied, {
    ok: true,
    values: ["server", "server", "server", "server", "server"],
    baselineValues: ["server", "server", "server", "server", "server"],
    rowRevision: "4",
    hasUnsavedChanges: false,
  });
});

test("applying choices rebases onto the latest server baseline for a dirty retry", () => {
  const review = reviewStaleSave({
    fields: [field("mineOnly"), field("serverOnly"), field("sameEdit"), field("keepMine"), field("keepServer")],
    baselineValues: ["a0", "b0", "c0", "d0", "e0"],
    mineValues: ["a1", "b0", "c1", "mine-d", "mine-e"],
    serverValues: ["a0", "b1", "c1", "server-d", "server-e"],
    latestServerRevision: "9223372036854775807",
  });
  const applied = applyStaleSaveReview(review, { keepMine: "mine", keepServer: "server" });

  assert.deepEqual(applied, {
    ok: true,
    values: ["a1", "b1", "c1", "mine-d", "server-e"],
    baselineValues: ["a0", "b1", "c1", "server-d", "server-e"],
    rowRevision: "9223372036854775807",
    hasUnsavedChanges: true,
  });
});
