import assert from "node:assert/strict";
import test from "node:test";
import { parsePostingTemplateApplied, parsePostingTemplatePreview, postingTemplateRequest } from "./postingTemplates.ts";

const amount = { amount: "9007199254740993.123456789", currency: "EUR" };
const reviewed = { templateId: "9007199254740993", document: "INV", date: "2026-10-22", inputs: { amount: amount.amount }, reviewToken: "reviewed" };
const preview = {
  reviewed,
  currency: "EUR",
  rows: [{ template_line_id: "7", account: "321", side: 2, amount, values: { document: "INV" } }],
  total_debit: { amount: "0.00", currency: "EUR" },
  total_credit: amount,
};

test("posting previews preserve money text and currency through apply responses", () => {
  const { reviewed: review, ...parsed } = parsePostingTemplatePreview(preview);
  assert.deepEqual(review, reviewed);
  assert.deepEqual(parsed.rows[0].amount, amount);
  assert.deepEqual(parsed.totalDebit, preview.total_debit);
  assert.deepEqual(parsed.totalCredit, amount);
  assert.deepEqual(parsePostingTemplateApplied({ posting: preview, inserted_ids: ["9007199254740993"] }), {
    posting: parsed, insertedIds: ["9007199254740993"],
  });
});

test("posting previews accept absent money and reject old strings or missing currency", () => {
  assert.equal(parsePostingTemplatePreview({ ...preview, total_debit: null }).totalDebit, null);
  assert.equal(parsePostingTemplatePreview({ ...preview, rows: [{ ...preview.rows[0], amount: null }] }).rows[0].amount, null);
  assert.throws(() => parsePostingTemplatePreview({ ...preview, total_credit: "10.00" }), /money/);
  assert.throws(() => parsePostingTemplatePreview({ ...preview, rows: [{ ...preview.rows[0], amount: { amount: "10.00" } }] }), /money/);
});

test("template inputs retain the raw-text protobuf contract without changing precision", () => {
  assert.deepEqual(postingTemplateRequest(" INV ", "2026-10-22", { amount: ` ${amount.amount} `, blank: " " }), {
    document: "INV", date: "2026-10-22", inputs: { amount: amount.amount },
  });
});

test("a preview without the values and the token of its review cannot be confirmed", () => {
  for (const incomplete of [undefined, { ...reviewed, reviewToken: "" }, { ...reviewed, templateId: 7 }, { ...reviewed, date: null }]) {
    assert.throws(() => parsePostingTemplatePreview({ ...preview, reviewed: incomplete }), /no review/);
  }
});
