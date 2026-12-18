import assert from "node:assert/strict";
import test from "node:test";
import { canPreviewJournal, journalIdFromRecordResponse, normalizeJournalResponse, recordLedgerKey } from "./journalPreview.ts";

test("normalizes sides, active lines, totals, and signed balance", () => {
  const preview = normalizeJournalResponse({ id: "7", journal_name: "SALE", total_debit: { amount: "12.50", currency: "EUR" }, total_credit: { amount: "10.00", currency: "EUR" }, balance: { amount: "-2.50", currency: "EUR" }, lines: [
    { id: "1", line_number: 1, side: 1, account: "311", amount: { amount: "12.50", currency: "EUR" }, deleted: false },
    { id: "2", lineNumber: 2, side: "JOURNAL_SIDE_CREDIT", account: "604", amount: { amount: "10.00", currency: "EUR" }, deleted: false },
    { id: "3", side: 1, deleted: true },
  ] });
  assert.deepEqual(preview.lines.map(({ side, account }) => ({ side, account })), [
    { side: "debit", account: "311" }, { side: "credit", account: "604" },
  ]);
  assert.deepEqual([preview.totalDebit, preview.totalCredit, preview.balance], ["12.50", "10.00", "-2.50"]);
});

test("preserves original foreign currency and conversion evidence", () => {
  const line = normalizeJournalResponse({ lines: [{ side: 2, source_table_name: "invoice", source_record_id: "12", source_row_revision: "4", original: { amount: "100", currency: "USD" }, conversion_evidence_id: "44", conversion_table_definition_id: "9007199254740993" }] }).lines[0];
  assert.deepEqual([line.sourceTableName, line.sourceRecordId, line.sourceRowRevision, line.originalAmount, line.originalCurrency, line.conversionEvidenceId], ["invoice", "12", "4", "100", "USD", "44"]);
  assert.equal(line.conversionTableDefinitionId, "9007199254740993");
});

test("maps absent and invalid journal metadata to not posted", () => {
  assert.equal(journalIdFromRecordResponse({ row: { data: { id: "2" } } }), null);
  assert.equal(journalIdFromRecordResponse({ row: { module_records: [{ module_id: "accounting", table_name: "journal_books", record_id: "19" }] } }), "19");
  assert.equal(journalIdFromRecordResponse({ journal_id: 0 }), null);
});

test("preview eligibility requires a clean committed exact current row", () => {
  const identity = { profile: "p", table: "t", recordId: "9", rowRevision: "9007199254740992" as const, journalId: "8" };
  const current = { profile: "p", table: "t", recordId: "9", rowRevision: "9007199254740992" as const };
  assert.equal(canPreviewJournal(identity, current, false, false), true);
  assert.equal(canPreviewJournal(identity, current, true, false), false);
  assert.equal(canPreviewJournal(identity, current, false, true), false);
  assert.equal(canPreviewJournal(identity, { ...current, recordId: "10" }, false, false), false);
  assert.notEqual(recordLedgerKey(current), recordLedgerKey({ ...current, rowRevision: "9007199254740993" }));
});

test("preserves the journal period reference and its display range", () => {
  const preview = normalizeJournalResponse({ accounting_period_id: "9007199254740993", period_start: "2017-12-01", period_end: "2017-12-31" });
  assert.equal(preview.accountingPeriodId, "9007199254740993");
  assert.equal(preview.periodStart, "2017-12-01");
  assert.equal(preview.periodEnd, "2017-12-31");
});


test("journal previews only consume double-entry references and retain large record IDs", () => {
  const reference = { module_id: "accounting", table_name: "journal_books", record_id: "9007199254740993" };
  assert.equal(journalIdFromRecordResponse({ module_records: [reference] }), reference.record_id);
  for (const invalid of [{ ...reference, module_id: "single_entry" }, { ...reference, table_name: "journal_lines" },
    { ...reference, record_id: 9007199254740992 }, { ...reference, record_id: "0" }, { ...reference, record_id: "-1" }]) {
    assert.equal(journalIdFromRecordResponse({ module_records: [invalid] }), null);
  }
});
