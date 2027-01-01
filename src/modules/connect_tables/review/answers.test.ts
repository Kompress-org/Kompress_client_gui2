import assert from "node:assert/strict";
import test from "node:test";
import type { Answer, Group, ReviewRow, Value } from "../api";
import { clearsReviewValues, hasReviewAnswers, acceptDifference, answerFor, answerQuestion, chooseTarget, linkRows, selectedRows, sourceSummary, typeValue, withAnswer } from "./answers.ts";

const line: Answer = {
  group: "lines", source_row: "7", choice: 1, main_rows: [], rows: {}, create: [], accepted: [],
  inputs: { pieces: { kind: { Decimal: "12.5" } } },
};

test("a new answer replaces only the same source row in the same group", () => {
  const firm = { ...line, group: "firm" };
  const sibling = { ...line, source_row: "8" };
  const original = [firm, sibling];
  const answers = withAnswer(original, line);
  const revised = { ...line, inputs: { pieces: { kind: { Decimal: "16" } } } };
  const result = withAnswer(answers, revised);
  assert.deepEqual(result, [firm, sibling, revised]);
  assert.equal(answerFor(answers, line), line);
  assert.equal(answerFor(result, line), revised);
  assert.equal(original.length, 2);
});

test("review answers stay clean after clearing inputs and restoring the original choice", () => {
  const clean = answerQuestion(line, "pieces");
  assert.equal(hasReviewAnswers([], [line]), false);
  assert.equal(hasReviewAnswers([line], [line]), true);
  assert.equal(hasReviewAnswers([clean], [line]), false);
  assert.equal(hasReviewAnswers([{ ...clean, choice: 2 }], [line]), true);
  const typed = typeValue(clean, "delivery", "1", { kind: { Text: "new" } });
  assert.equal(hasReviewAnswers([typed], [line]), true);
  assert.equal(clearsReviewValues(typed, typeValue(typed, "delivery", "1")), false);
  assert.equal(clearsReviewValues(typed, chooseTarget(typed, "other", "2")), false);
  assert.equal(clearsReviewValues(typed, linkRows(typed, "delivery", ["3"])), true);
  assert.equal(clearsReviewValues({ ...clean, main_rows: ["4", "5"] }, { ...clean, choice: 2 }), true);
  const accepted = acceptDifference(clean, { target: "delivery", row: "3", column: "7" }, true);
  assert.equal(clearsReviewValues(accepted, linkRows(accepted, "delivery", ["4"])), true);
});

test("adding a delivery keeps the suggestion and removing it clears only its accepted differences", () => {
  const first = { target: "delivery", row: "21", column: "8" };
  const second = { ...first, row: "22" };
  const other = { ...first, target: "card" };
  const suggested = selectedRows(line, true, [{ row: "21" }]);
  const both = linkRows({ ...line, accepted: [first, other] }, "delivery", [...suggested, "22"]);
  assert.deepEqual(both.main_rows, ["21", "22"]);
  assert.deepEqual(selectedRows(both, true, [{ row: "21" }]), ["21", "22"]);
  assert.deepEqual(selectedRows(both, false, [{ row: "4" }]), ["4"]);
  const remaining = linkRows(acceptDifference(both, second, true), "delivery", ["22"]);
  assert.deepEqual(remaining.accepted, [other, second]);
  assert.equal(remaining.inputs, line.inputs);
});

test("choosing an existing row and creating a row for a related table are mutually exclusive", () => {
  const accepted = { target: "card", row: "5", column: "1" };
  const original = { ...line, accepted: [accepted], rows: { card: "5", item: "7" } };
  const create = chooseTarget(original, "card", "create");
  assert.deepEqual(create.rows, { item: "7" });
  assert.deepEqual(create.accepted, []);
  assert.deepEqual(create.create, ["card"]);
  const picked = chooseTarget(create, "card", "12");
  assert.deepEqual(picked.create, []);
  assert.deepEqual(picked.rows, { item: "7", card: "12" });
  assert.equal(original.rows.card, "5");
});

test("ticking a difference twice does not duplicate it and unticking preserves the other columns", () => {
  const price = { target: "delivery", row: "4", column: "20" };
  const quantity = { ...price, column: "21" };
  const accepted = acceptDifference({ ...line, accepted: [quantity, price] }, price, true);
  assert.deepEqual(accepted.accepted, [quantity, price]);
  assert.deepEqual(acceptDifference(accepted, price, false).accepted, [quantity]);
});

test("ticking a difference again after its value changed keeps only the value shown last", () => {
  const first = { target: "card", row: "4", column: "20", after: { kind: { Decimal: "20" } } };
  const changed = { ...first, after: { kind: { Decimal: "24" } } };
  assert.deepEqual(acceptDifference({ ...line, accepted: [first] }, changed, true).accepted, [changed]);
});

test("replacing or clearing one suggested value preserves other columns, questions and currencies", () => {
  const price = { kind: { Money: { amount: "1.20", currency: "EUR" } } };
  const quantity = { kind: { Decimal: "48" } };
  const a = typeValue(typeValue(line, "delivery", "7", price), "card", "7", quantity);
  const b = typeValue(a, "delivery", "7", { kind: { Money: { amount: "1.10", currency: "EUR" } } });
  assert.equal(b.typed?.length, 2);
  assert.deepEqual(typeValue(b, "delivery", "7").typed, [{ target: "card", column: "7", value: quantity }]);
  assert.deepEqual(chooseTarget(a, "card", "21").typed, [{ target: "delivery", column: "7", value: price }]);
  assert.deepEqual(linkRows(a, "delivery", ["3"]).typed, []);
  assert.deepEqual(linkRows(chooseTarget(a, "item", "create"), "delivery", ["3"]).create, []);
  assert.equal(a.inputs, line.inputs);
});

test("zero is an answer and clearing it asks the server for the suggestion again", () => {
  const rate = { kind: { Decimal: "0" } };
  const answered = answerQuestion(line, "rate", rate);
  assert.deepEqual(answered.inputs, { ...line.inputs, rate });
  assert.deepEqual(answerQuestion(answered, "rate").inputs, line.inputs);
});

test("a line keeps its name and discount with the original amount, ahead of other prices", () => {
  const table = { id: "8", name: "Lines", global: true };
  const name = { id: "3", name: "Description", table };
  const group: Group = { key: "goods", label: "Goods", each: name, main: "item", can_leave_out: true,
    targets: [{ key: "item", table, label: "Item", find: [], can_create: true, pairs: [
      { column: name, value: { kind: { Ask: { key: "name", label: "Name", suggest_next: false,
        initial: { kind: { Source: name } } } } } },
    ] }] };
  const amount = (name: string, value: string) => ({ name, value: { kind: { Money: { amount: value, currency: "EUR" } } } });
  const unit = { ...name, name: "Unit" };
  group.targets[0].remember = { table, keys: [{ column: unit, value: { kind: { Source: unit } } }], row: name, inputs: [] };
  group.targets[0].pairs.push({ column: name, value: { kind: { Reduced: {
    amount: { ...name, name: "Amount" }, via: name, column: name, find: [], label: "Discount",
  } } } });
  const source: ReviewRow["source"] = [amount("Unit price", "30.00"), { name: name.name, value: { kind: { Text: "Chocolate" } } },
    { name: "Quantity", value: { kind: { Decimal: "2" } } }, { name: "Unit", value: { kind: { Text: "boxes" } } },
    amount("Amount", "60.00"), amount("Discount", "-6.00")];
  const summary = sourceSummary(group, source);
  assert.equal(summary.title, source[1]);
  assert.deepEqual(summary.visible, source.slice(2));
  assert.deepEqual(summary.rest, [source[0]]);
});

test("the unit stands beside the count that a typed number multiplies", () => {
  const table = { id: "8", name: "Lines", global: true }, column = (name: string) => ({ id: String(name.length), name, table });
  const source = (name: string) => ({ kind: { Source: column(name) } }), pieces = { kind: { Ask: { key: "pieces", label: "Pieces", suggest_next: false } } };
  const line = (code: string, right: Value = pieces) => {
    const group: Group = { key: "goods", label: "Goods", each: column("Lines"), main: "item", can_leave_out: true, targets: [{ key: "item", table, label: "Item", find: [], can_create: true,
      pairs: [{ column: column("Stock"), value: { kind: { Multiply: { left: source("Amount in"), right } } } }],
      remember: { table, keys: [{ column: column("Kept"), value: source("Counted in") }], row: column("Row"), inputs: [] } }] };
    const fields: ReviewRow["source"] = [{ name: "Amount in", value: { kind: { Decimal: "25" } } }, { name: "Counted in", value: { kind: { Text: code } } }];
    const { visible, rest, counted } = sourceSummary(group, fields, text => text === "XBX");
    return [visible.map(({ name }) => name), rest.map(({ name }) => name), counted && [counted.count!.name, counted.unit.name]];
  };
  // The code itself stays with the details.
  assert.deepEqual(line("XBX"), [["Amount in"], ["Counted in"], ["Amount in", "Counted in"]]);
  // A text that is no unit, or a count nobody types anything for, keeps its own row.
  assert.deepEqual(line("SKU-7"), [["Amount in", "Counted in"], [], undefined]);
  assert.deepEqual(line("XBX", source("Other")), [["Amount in", "Counted in"], [], undefined]);
});

// As JavaScript numbers these two are the same record.
const [wide, next] = ["9007199254740992", "9007199254740993"];

test("neighbouring records past 2^53 keep their own answers, selections and ticks", () => {
  const first = { ...line, source_row: wide };
  const answers = withAnswer(withAnswer([], first), { ...line, source_row: next, choice: 2 });
  assert.equal(answers.length, 2);
  assert.equal(answerFor(answers, first), first);
  const ticks = [wide, next].map(row => ({ target: "delivery", row, column: "8" }));
  const both = linkRows({ ...line, accepted: ticks }, "delivery", [wide, next]);
  assert.deepEqual(both.accepted, ticks);
  const remaining = linkRows(both, "delivery", both.main_rows.filter(row => row !== wide));
  assert.deepEqual([remaining.main_rows, remaining.accepted], [[next], [ticks[1]]]);
  const values = typeValue(typeValue(line, "delivery", wide, { kind: { Integer: wide } }), "delivery", next, { kind: { Integer: next } });
  assert.deepEqual(typeValue(values, "delivery", wide).typed, [{ target: "delivery", column: next, value: { kind: { Integer: next } } }]);
});

test("a difference ticked on the earlier record does not move to the one chosen instead", () => {
  const stale = { target: "card", row: wide, column: "20", after: { kind: { Link: { id: wide } } } };
  const answer = { ...line, accepted: [stale], rows: { card: wide } };
  assert.deepEqual(chooseTarget(answer, "card", next).accepted, []);
  assert.deepEqual(chooseTarget(answer, "card", wide).accepted, [stale]);
});

test("a row that would be created is no selection, although its zero is text", () => {
  assert.deepEqual(selectedRows(line, true, [{ row: "0" }]), []);
  assert.deepEqual(selectedRows(line, false, [{ row: "0" }, { row: next }]), [next]);
});

test("the source summary uses display fields before technical details", () => {
  const group: Group = { key: "header", label: "Header", main: "target", can_leave_out: false, targets: [] };
  const fields: ReviewRow["source"] = ["Protocol", "Process", "Reference", "Company"].map((name, index) =>
    ({ name, in_display: index >= 2, value: { kind: { Text: name } } }));
  const shown = sourceSummary(group, fields);
  assert.deepEqual(shown.visible, fields.slice(2));
  assert.deepEqual(shown.rest, fields.slice(0, 2));
  assert.deepEqual(sourceSummary(group, fields.slice(0, 2)).visible, fields.slice(0, 2));
});
