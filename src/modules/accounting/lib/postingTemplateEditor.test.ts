import assert from "node:assert/strict";
import test from "node:test";
import { blankEditorTemplate, editableTemplate, editorIssue, lineRow, needsAmountInput, type StoredLine } from "./postingTemplateEditor.ts";

const stored = (overrides: Partial<StoredLine>): StoredLine => ({
  account: "518", accountInput: "", side: "debit", amountKind: "input", amountInput: "amount", amountRate: "", amountScript: "", whenInput: "", ...overrides,
});
const amountInput = { key: "amount", kind: "money", required: true };

test("a blank template is incomplete until it has a name and accounts", () => {
  const template = blankEditorTemplate();
  assert.equal(editorIssue(template), "posting-template-issue-name");
  template.name = "Received invoice";
  assert.equal(editorIssue(template), "posting-template-issue-incomplete");
  template.lines[0].account = "518";
  template.lines[1].account = "321";
  assert.equal(editorIssue(template), null);
});

test("saving needs both sides and at most one balancing line", () => {
  const template = blankEditorTemplate();
  template.name = "x";
  template.lines.forEach((line) => { line.account = "1"; });
  template.lines[1].side = "debit";
  assert.equal(editorIssue(template), "posting-template-issue-sides");
  template.lines[1].side = "credit";
  template.lines[0].amount = { kind: "rest" };
  assert.equal(editorIssue(template), "posting-template-issue-rest");
});

test("rows carry only the columns of their amount kind", () => {
  assert.deepEqual(lineRow("4", { account: "013/343", side: "debit", amount: { kind: "rate", rate: " 0.23 " } }, 1), {
    template_id: "4", ordinal: "1", account: "013/343", side: "debit", amount_kind: "rate", amount_input: "amount", amount_rate: "0.23",
  });
  assert.deepEqual(lineRow("4", { account: "321", side: "credit", amount: { kind: "rest" } }, 2), {
    template_id: "4", ordinal: "2", account: "321", side: "credit", amount_kind: "rest",
  });
});

test("a template of only a balancing line asks for no amount", () => {
  const template = blankEditorTemplate();
  template.lines = [{ account: "1", side: "debit", amount: { kind: "rest" } }];
  assert.equal(needsAmountInput(template), false);
});

test("copying shows simple templates and refuses anything it would drop", () => {
  const lines = [stored({}), stored({ account: "343", amountKind: "rate", amountRate: "0.23" }), stored({ account: "321", side: "credit", amountKind: "rest", amountInput: "" })];
  assert.equal(editableTemplate("Invoice", [amountInput], lines, 0)?.lines.length, 3);
  assert.equal(editableTemplate("Invoice", [amountInput], [stored({ amountKind: "script", amountInput: "", amountScript: "$amount" })], 0), null);
  assert.equal(editableTemplate("Invoice", [amountInput], [stored({ whenInput: "amount" })], 0), null);
  assert.equal(editableTemplate("Invoice", [amountInput], [stored({ account: "", accountInput: "bank" })], 0), null);
  assert.equal(editableTemplate("Invoice", [amountInput, { key: "bank", kind: "account", required: true }], lines, 0), null);
  assert.equal(editableTemplate("Invoice", [amountInput], lines, 1), null);
});
