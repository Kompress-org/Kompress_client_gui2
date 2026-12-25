import assert from "node:assert/strict";
import test from "node:test";
import type { Answer } from "../api";
import { acceptDifference, answerFor, chooseTarget, linkRows, selectedRows, withAnswer } from "./answers.ts";

const line: Answer = {
  group: "lines", source_row: 7, choice: 1, main_rows: [], rows: {}, create: [], accepted: [],
  inputs: { pieces: { kind: { Decimal: "12.5" } } },
};

test("a new answer replaces only the same source row in the same group", () => {
  const firm = { ...line, group: "firm" };
  const sibling = { ...line, source_row: 8 };
  const original = [firm, sibling];
  const answers = withAnswer(original, line);
  const revised = { ...line, inputs: { pieces: { kind: { Decimal: "16" } } } };
  const result = withAnswer(answers, revised);
  assert.deepEqual(result, [firm, sibling, revised]);
  assert.equal(answerFor(answers, line), line);
  assert.equal(answerFor(result, line), revised);
  assert.equal(original.length, 2);
});

test("adding a delivery keeps the suggestion and removing it clears only its accepted differences", () => {
  const first = { target: "delivery", row: 21, column: 8 };
  const second = { ...first, row: 22 };
  const other = { ...first, target: "card" };
  const suggested = selectedRows(line, true, [{ row: 21 }]);
  const both = linkRows({ ...line, accepted: [first, other] }, "delivery", [...suggested, 22]);
  assert.deepEqual(both.main_rows, [21, 22]);
  assert.deepEqual(selectedRows(both, true, [{ row: 21 }]), [21, 22]);
  assert.deepEqual(selectedRows(both, false, [{ row: 4 }]), [4]);
  const remaining = linkRows(acceptDifference(both, second, true), "delivery", [22]);
  assert.deepEqual(remaining.accepted, [other, second]);
  assert.equal(remaining.inputs, line.inputs);
});

test("choosing an existing row and creating a row for a related table are mutually exclusive", () => {
  const accepted = { target: "card", row: 5, column: 1 };
  const original = { ...line, accepted: [accepted], rows: { card: 5, item: 7 } };
  const create = chooseTarget(original, "card", "create");
  assert.deepEqual(create.rows, { item: 7 });
  assert.deepEqual(create.accepted, []);
  assert.deepEqual(create.create, ["card"]);
  const picked = chooseTarget(create, "card", 12);
  assert.deepEqual(picked.create, []);
  assert.deepEqual(picked.rows, { item: 7, card: 12 });
  assert.equal(original.rows.card, 5);
});

test("ticking a difference twice does not duplicate it and unticking preserves the other columns", () => {
  const price = { target: "delivery", row: 4, column: 20 };
  const quantity = { ...price, column: 21 };
  const accepted = acceptDifference({ ...line, accepted: [quantity, price] }, price, true);
  assert.deepEqual(accepted.accepted, [quantity, price]);
  assert.deepEqual(acceptDifference(accepted, price, false).accepted, [quantity]);
});
