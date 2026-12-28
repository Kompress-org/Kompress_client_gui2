import assert from "node:assert/strict";
import test from "node:test";

import type { CarryForwardAllocation } from "./accounting.ts";
import { afterCarryWrite, carryEditorDirty, type CarryEditor, carryLineChanged, assignAccount, buildStreams, conditionChanges, lineConditions, lineRecord, lineShape, type CarryConditionRow, type CarryLine, type CarryLineRow, type SimpleLine } from "./carryForwardStreams.ts";

function row(id: string, fields: Partial<CarryLineRow> = {}): CarryLineRow {
  return {
    id, revision: "1" as const, transferId: "1", label: "", kind: "query", groupBy: "account", take: "rest", takeAmount: "", takeQuantity: "",
    whenSign: "any", targetMode: "fixed", targetAccountId: "9", targetNumber: "431", counterAccountId: "", counterNumber: "", rewriteFrom: "", ...fields,
  };
}

function conditions(lineId: string, ...items: [string, string, string][]): CarryConditionRow[] {
  return items.map(([attribute, operator, value], index) => ({ id: `${lineId}${index}`, revision: "1" as const, lineId, attribute, operator, value }));
}

function line(row: CarryLineRow, items: CarryConditionRow[]): CarryLine {
  return { row, conditions: items, shape: lineShape(row, items) };
}

function allocation(lineId: string, source: string, target: string, amount: string): CarryForwardAllocation {
  const money = { amount, currency: "EUR" };
  return { transfer_id: "1", line_id: lineId, line_label: "", source_account: source, source_amount: money, share: "1", target_account: target, amount: money, denomination_currency: "", quantity: null, is_counter: false };
}

test("the screen reads plain streams, balance sheet and income classes, typed amounts and signs", () => {
  assert.deepEqual(lineShape(row("1"), conditions("1", ["account", "under", "501"], ["account", "not", "504"])),
    { kind: "simple", source: { kind: "accounts", accounts: ["501"] }, except: ["504"], sign: "any", target: { kind: "account", number: "431" } });
  assert.deepEqual(lineShape(row("2", { targetMode: "same", targetAccountId: "", targetNumber: "" }), conditions("2", ["class", "is", "a"], ["class", "is", "P"])),
    { kind: "simple", source: { kind: "balance-sheet" }, except: [], sign: "any", target: { kind: "same" } });
  assert.deepEqual(lineShape(row("3"), conditions("3", ["class", "is", "N"], ["class", "is", "V"])).kind, "simple");
  assert.deepEqual(lineShape(row("4", { kind: "manual", groupBy: "total", take: "fixed", takeAmount: "5000" }), []),
    { kind: "typed", amount: "5000", target: "431" });
  assert.deepEqual(lineShape(row("5", { take: "all", whenSign: "negative", targetNumber: "231" }), conditions("5", ["account", "under", "221"])),
    { kind: "simple", source: { kind: "accounts", accounts: ["221"] }, except: [], sign: "negative", target: { kind: "account", number: "231" } });
});

test("lines the screen cannot edit are other", () => {
  const other = { kind: "other" };
  assert.deepEqual(lineShape(row("1", { take: "percent", takeAmount: "60" }), conditions("1", ["account", "under", "501"])), other);
  assert.deepEqual(lineShape(row("2", { take: "all" }), conditions("2", ["account", "under", "501"])), other);
  assert.deepEqual(lineShape(row("3", { targetMode: "rewrite", rewriteFrom: "311" }), conditions("3", ["account", "under", "311"])), other);
  assert.deepEqual(lineShape(row("4"), conditions("4", ["class", "is", "A"])), other);
  assert.deepEqual(lineShape(row("5"), conditions("5", ["class", "is", "A"], ["class", "is", "P"], ["account", "under", "211"])), other);
  assert.deepEqual(lineShape(row("6"), conditions("6", ["side", "is", "debit"])), other);
  assert.deepEqual(lineShape(row("7"), conditions("7", ["account", "is", "211"])), other);
});

test("a plain stream takes the rest, a signed one takes its accounts whole", () => {
  const plain: SimpleLine = { kind: "simple", source: { kind: "income" }, except: ["504"], sign: "any", target: { kind: "account", number: "431" } };
  assert.deepEqual(lineConditions(plain), [
    { attribute: "class", operator: "is", value: "N" }, { attribute: "class", operator: "is", value: "V" },
    { attribute: "account", operator: "not", value: "504" },
  ]);
  assert.equal(lineRecord("1", plain, "9").take, "rest");
  assert.equal(lineRecord("1", plain, "9").target_account, "9");
  const signed = lineRecord("1", { ...plain, sign: "negative" }, "9");
  assert.equal(signed.take, "all");
  assert.equal(signed.when_sign, "negative");
  const same = lineRecord("1", { ...plain, target: { kind: "same" } }, "9");
  assert.equal(same.target_mode, "same");
  assert.equal(same.target_account, "");
  assert.equal(same.group_by, "account");
  assert.deepEqual(lineRecord("1", { kind: "typed", amount: "5000", target: "411" }, "7"), {
    counter_account: "", transfer_id: "1", label: "", take_quantity: "", rewrite_from: "", kind: "manual", group_by: "total", take: "fixed",
    take_amount: "5000", when_sign: "any", target_mode: "fixed", target_account: "7",
  });
});

test("saving a line only adds and deletes the conditions that changed", () => {
  const existing = conditions("1", ["account", "under", "501"], ["account", "under", "502"], ["account", "under", "501"]);
  const changes = conditionChanges(existing, [
    { attribute: "account", operator: "under", value: "501" }, { attribute: "account", operator: "under", value: "602" },
  ]);
  assert.deepEqual(changes.create, [{ attribute: "account", operator: "under", value: "602" }]);
  assert.deepEqual(changes.remove.map((item) => item.value), ["502", "501"]);
});

test("every target account gets one stream with everything flowing into it", () => {
  const result = line(row("1"), conditions("1", ["class", "is", "N"], ["class", "is", "V"]));
  const typed = line(row("2", { kind: "manual", groupBy: "total", take: "fixed", takeAmount: "500" }), []);
  const unchanged = line(row("3", { targetMode: "same", targetAccountId: "", targetNumber: "" }), conditions("3", ["class", "is", "A"], ["class", "is", "P"]));
  const view = buildStreams([result, typed, unchanged], [
    allocation("1", "602", "431", "3000"), allocation("1", "501", "431", "-1400"), allocation("2", "", "431", "500"),
    allocation("3", "211", "211", "900"), allocation("3", "431", "431", "200"), allocation("3", "221", "221", "50.5"),
  ]);
  assert.deepEqual(view.streams.map((stream) => [stream.target, stream.entries.map((item) => item.source)]), [
    ["431", ["", "431", "501", "602"]],
  ]);
  assert.deepEqual(view.streams[0].lines.map((item) => item.row.id), ["1", "2"]);
  assert.deepEqual(view.unchanged.entries.map((item) => item.source), ["211", "221"]);
  assert.deepEqual(view.unchanged.lines.map((item) => item.row.id), ["3"]);
  assert.deepEqual(view.others, []);
});

test("a left-behind account joins the plain stream into its target or starts one", () => {
  const into = line(row("1"), conditions("1", ["account", "under", "501"], ["account", "not", "378"]));
  const joined = assignAccount([into], "378", "431");
  assert.equal(joined.line?.row.id, "1");
  assert.deepEqual(joined.shape.source, { kind: "accounts", accounts: ["501", "378"] });
  assert.deepEqual(joined.shape.except, []);
  const created = assignAccount([into], "378", "378");
  assert.equal(created.line, undefined);
  assert.deepEqual(created.shape, { kind: "simple", source: { kind: "accounts", accounts: ["378"] }, except: [], sign: "any", target: { kind: "same" } });
  const signed = line(row("2", { take: "all", whenSign: "negative" }), conditions("2", ["account", "under", "221"]));
  assert.equal(assignAccount([signed], "378", "431").line, undefined);
});


test("counter accounts survive line editing and same-account counters remain separate streams", () => {
  const stored = line(row("1", { targetMode: "same", targetAccountId: "", targetNumber: "", counterAccountId: "7", counterNumber: "701" }), conditions("1", ["account", "under", "221"]));
  assert.equal(stored.shape.kind, "simple");
  if (stored.shape.kind !== "simple") return;
  assert.equal(stored.shape.counterAccount, "701");
  assert.equal(lineRecord("1", stored.shape, "", "7").counter_account, "7");
  const primary = allocation("1", "221", "221", "1000.00");
  const counter = { ...allocation("1", "221", "701", "-1000.00"), is_counter: true };
  const view = buildStreams([stored], [primary, counter]);
  assert.equal(view.unchanged.entries.length, 1);
  assert.equal(view.streams[0].target, "701");
  assert.equal(view.streams[0].entries[0].isCounter, true);
  assert.equal(view.streams[0].entries[0].amount, "-1000.00");
});

test("carry-forward lines are clean after restoring accounts, amount and optional counter-account", () => {
  const simple: SimpleLine = { kind: "simple", source: { kind: "accounts", accounts: ["321"] }, except: [], sign: "any", target: { kind: "same" } };
  assert.equal(carryLineChanged(simple, { ...simple, counterAccount: "" }), false);
  assert.equal(carryLineChanged(simple, { ...simple, except: ["325"] }), true);
  assert.equal(carryLineChanged(simple, { ...simple, source: { kind: "income" } }), true);
  const typed = { kind: "typed" as const, amount: "12", target: "431" };
  assert.equal(carryLineChanged(typed, { ...typed, amount: "13" }), true);
  assert.equal(carryLineChanged(typed, { ...typed }), false);
});

test("carry assignment edits are clean again at the original target", () => {
  const assignment = { key: "assign:1:321", initial: "321", target: "431" };
  assert.equal(carryEditorDirty(null), false);
  assert.equal(carryEditorDirty(assignment), true);
  assert.equal(carryEditorDirty({ ...assignment, target: "" }), true);
  assert.equal(carryEditorDirty({ ...assignment, target: "321" }), false);
});

test("balance-sheet writes retain line and assignment drafts and only the submitted editor closes", () => {
  const draft: CarryEditor = {
    key: "new:1", dirty: true, targetEditable: true,
    draft: { line: { kind: "typed", amount: "12", target: "431" }, onDirty: () => {} },
  };
  const assignment = { key: "assign:1:321", initial: "321", target: "431" };
  for (const editor of [draft, assignment]) {
    assert.equal(carryEditorDirty(editor), true);
    assert.equal(afterCarryWrite(editor, editor, "balance-sheet"), editor);
    assert.equal(afterCarryWrite(editor, editor, undefined), null);
  }
  assert.equal(afterCarryWrite(assignment, draft, undefined), assignment);
});
