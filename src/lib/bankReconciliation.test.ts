import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { FluentBundle, FluentResource } from "@fluent/bundle";
import { minimumAmount, needsAttention, proposedResolution, type ReviewItem, candidateKey, selectedAllocations, parseBankSuggestions, parseBankBinding, parseBankWorkspace, parseBankReconciliation, parseBankMatch, SourceKind, canCommitPreview, bindingRecord, sourceRecord, emptyBinding, type BankPreview, type DuplicateDecision } from "./bankReconciliation.ts";
import { configureDateOrder, formatTemporal } from "./temporal.ts";

const record = { kind: SourceKind.Invoice, table_id: "9007199254740993", row_id: "9007199254740995", version: "2" };
const candidate = { record, amount: "12.34567890123456789012345678", remaining_amount: "12.34567890123456789012345678", reference: "0000123", counterparty: "A", date: "2026-09-27", evidence: ["Payment reference agrees"], evidence_codes: [1] };

test("bank allocations retain exact decimals, leading reference zeroes and 64-bit IDs", () => {
  const result = parseBankSuggestions({ ambiguous: false, candidates: [candidate] });
  const allocations = selectedAllocations(result.candidates, { [candidateKey(record)]: "0.00000000000000000000000001" });
  assert.equal(result.candidates[0].reference, "0000123");
  assert.deepEqual(allocations, [{ record, amount: "0.00000000000000000000000001" }]);
  assert.throws(() => parseBankSuggestions({ ambiguous: false, candidates: [{ ...candidate, record: { ...record, row_id: 9007199254740995 } }] }));
  assert.throws(() => parseBankSuggestions({ ambiguous: false, candidates: [{ ...candidate, amount: 12.3 }] }));
});

test("invalid choices never cross the bank allocation boundary", () => {
  for (const amount of ["-1", "0", "0.00", "1e2", "NaN", " 1", "1,00"]) {
    assert.throws(() => selectedAllocations([candidate], { [candidateKey(record)]: amount }));
  }
  assert.deepEqual(selectedAllocations([candidate], {}), []);
  assert.deepEqual(selectedAllocations([candidate], { "stale:record": "12" }), []);
  assert.throws(() => parseBankSuggestions({ ambiguous: false, candidates: [{ ...candidate, record: { ...record, kind: 99 } }] }));
  assert.throws(() => parseBankSuggestions({ ambiguous: "false", candidates: [candidate] }));
});

test("binding edits become typed bank configuration records", () => {
  const source = { id: "", revision: "", kind: SourceKind.Invoice, table_id: "4", amount_column_id: "5", date_column_id: "6", reference_column_id: "",
    counterparty_column_id: "", account_column_id: "", currency_column_id: "", credit_column_id: "", flow: 4 as const };
  assert.deepEqual(sourceRecord("9", source), { binding_id: "9", kind: "invoice", table_id: "4", amount_column_id: "5", credit_column_id: "", date_column_id: "6",
    reference_column_id: "", counterparty_column_id: "", account_column_id: "", currency_column_id: "", flow: "debit_credit" });
  const binding = bindingRecord({ ...emptyBinding(), bank: 3, name: "Main", sources: [{ ...source, id: "7", revision: "2" }], iban: "SK00", currency: "EUR" });
  assert.equal(binding.bank, "tatra");
  assert.deepEqual(Object.keys(binding).filter((key) => ["id", "revision", "sources", "iban", "currency"].includes(key)), []);
});

test("unverified bank support remains explicit and rejects unknown protocol states", () => {
  const workspace = { bindings: [], tables: [], statements: [], support: [{ bank: 1, format: 1, state: 1, description: "Awaiting exports" }] };
  assert.equal(parseBankWorkspace(workspace).support[0].state, 1);
  assert.throws(() => parseBankWorkspace({ ...workspace, support: [{ ...workspace.support[0], state: 99 }] }));
});

test("reconciliation dates stay canonical and render according to date preferences", () => {
  const report = parseBankReconciliation({ id: "1", binding_id: "2", through_date: "2026-09-27", reconciled_through: "2026-09-20",
    statement_opening_balance: "100", statement_closing_balance: "150", ledger_opening_balance: "100", ledger_closing_balance: "150",
    issues: [{ kind: 7, message: "Missing statement", entry_id: "", record_id: "", blocking: true, duplicate_statement_reference: "", duplicate_entry_index: 0 }], created_at: "2026-09-27T12:00:00Z", source_fingerprint: "hash" });
  configureDateOrder("day-month-year");
  assert.equal(formatTemporal(report.reconciled_through), "20-09-2026");
  configureDateOrder("year-month-day");
  assert.equal(formatTemporal(report.reconciled_through), "2026-09-20");
  assert.equal(report.through_date, "2026-09-27");
  assert.throws(() => parseBankReconciliation({ ...report, reconciled_through: "20-09-2026" }));
});

test("bank screen translations exist in all supported languages", () => {
  const files = ["../pages/BankReconciliationPage.tsx", "../components/modules/BankBindingEditor.tsx", "../components/modules/BankTransactionReview.tsx", "../components/modules/BankRecordDraft.tsx"];
  const keys = new Set(files.flatMap((path) => [...readFileSync(new URL(path, import.meta.url), "utf8").matchAll(/tr\("(bank-[a-z-]+)"/g)].map((match) => match[1])));
  for (const prefix of ["kind", "flow"]) for (const value of [1, 2, 3]) keys.add(`bank-${prefix}-${value}`);
  keys.add("bank-flow-4");
  for (const value of [1, 2, 3, 4, 5]) keys.add(`bank-evidence-${value}`);
  for (const value of [1, 2, 3, 4]) keys.add(`bank-state-${value}`);
  for (const lang of ["en", "sk", "cs", "hu"]) {
    const bundle = new FluentBundle(lang);
    const resource = new FluentResource(readFileSync(new URL(`../i18n/locales/${lang}/main.ftl`, import.meta.url), "utf8"));
    bundle.addResource(resource);
    for (const key of keys) assert.ok(bundle.hasMessage(key), `${lang}: ${key}`);
  }
});

test("possible duplicate decisions require an explicit choice and reason and never override reference conflicts", () => {
  const preview: BankPreview = { token: "preview", file_sha256: "hash", binding_id: "1", existing_import_id: "", can_commit: false, issues: [], statements: [
    { statement: { id: "", binding_id: "1", bank_reference: "S1", iban: "", currency: "EUR",
      from_date: "2026-09-01", to_date: "2026-09-30", opening_balance: "0", closing_balance: "0",
      imported_at: "", import_id: "", filename: "statement.csv", parser_version: "1" }, entries: [], issues: [{ kind: 4, message: "Possible duplicate", entry_id: "0", record_id: "12", blocking: true, duplicate_statement_reference: "", duplicate_entry_index: 0 }] },
  ] };
  const decision: DuplicateDecision = { statement_reference: "S1", entry_index: 0, choice: 1, existing_entry_id: "", reason: "Two separate payments confirmed", existing_statement_reference: "", existing_entry_index: 0 };
  assert.equal(canCommitPreview(preview, []), false);
  assert.equal(canCommitPreview(preview, [{ ...decision, choice: 0 }]), false);
  assert.equal(canCommitPreview(preview, [{ ...decision, reason: " " }]), false);
  assert.equal(canCommitPreview(preview, [decision]), true);
  assert.equal(canCommitPreview(preview, [{ ...decision, choice: 2 }]), false);
  assert.equal(canCommitPreview(preview, [{ ...decision, choice: 2, existing_entry_id: "12" }]), true);
  assert.equal(canCommitPreview(preview, [{ ...decision, statement_reference: "S2" }]), false);
  preview.statements[0].issues[0].kind = 5;
  assert.equal(canCommitPreview(preview, [decision]), false);
});

test("duplicates within one file must identify the earlier statement and transaction", () => {
  const preview: BankPreview = { token: "preview", file_sha256: "hash", binding_id: "1", existing_import_id: "", can_commit: false, issues: [], statements: [
    { statement: { id: "", binding_id: "1", bank_reference: "S2", iban: "", currency: "EUR",
      from_date: "2026-09-01", to_date: "2026-09-30", opening_balance: "0", closing_balance: "0",
      imported_at: "", import_id: "", filename: "statement.csv", parser_version: "1" }, entries: [], issues: [{ kind: 4, message: "Possible duplicate", entry_id: "0", record_id: "", blocking: true, duplicate_statement_reference: "S1", duplicate_entry_index: 2 }] },
  ] };
  const decision: DuplicateDecision = { statement_reference: "S2", entry_index: 0, choice: 2, existing_entry_id: "", reason: "Overlapping exports", existing_statement_reference: "S1", existing_entry_index: 2 };
  assert.equal(canCommitPreview(preview, [decision]), true);
  assert.equal(canCommitPreview(preview, [{ ...decision, existing_statement_reference: "S3" }]), false);
  assert.equal(canCommitPreview(preview, [{ ...decision, existing_entry_index: 1 }]), false);
  preview.issues.push({ kind: 1, message: "Duplicate file", entry_id: "", record_id: "", blocking: true, duplicate_statement_reference: "", duplicate_entry_index: 0 });
  assert.equal(canCommitPreview(preview, [decision]), false);
});

test("match responses retain the evidence needed to detect changed bindings", () => {
  const match = { id: "1", entry_id: "2", kind: SourceKind.Invoice, allocations: [{ record, amount: "12.50" }], state: 1,
    created_at: "2026-09-27T12:00:00Z", created_by: "actor", reason: "Confirmed", mapping_fingerprint: "evidence", purpose: 1 };
  assert.equal(parseBankMatch(match).mapping_fingerprint, "evidence");
  assert.throws(() => parseBankMatch({ ...match, mapping_fingerprint: undefined }));
  assert.throws(() => parseBankMatch({ ...match, state: 0 }));
});


test("suggested allocations use exact remaining values without floating point rounding", () => {
  assert.equal(minimumAmount("40.00", "100.00"), "40.00");
  assert.equal(minimumAmount("9007199254740993.01", "9007199254740993.02"), "9007199254740993.01");
  assert.equal(minimumAmount("0.00000000000000000000000001", "0.01"), "0.00000000000000000000000001");
  assert.throws(() => minimumAmount("-1", "1"));
});

test("a transaction needs review until every configured relationship is resolved", () => {
  const item = { entry: {}, matches: [], groups: [
    { kind: 1, state: 3, proposed_allocations: [], proposed_purpose: 1 },
    { kind: 2, state: 1, proposed_allocations: [{ record, amount: "40" }], proposed_purpose: 2 },
    { kind: 3, state: 3, proposed_allocations: [], proposed_purpose: 1 },
  ] } as unknown as ReviewItem;
  assert.equal(needsAttention(item), true);
  assert.deepEqual(proposedResolution(item), [{ kind: 2, purpose: 2, allocations: [{ record, amount: "40" }] }]);
  item.groups[1].state = 3;
  assert.equal(needsAttention(item), false);
  item.groups[2].state = 4;
  assert.equal(needsAttention(item), true);
});


test("atomic bank save responses retain binding and source revisions as exact strings", () => {
  const saved = { ...emptyBinding(), id: "9007199254740993", revision: "9007199254740995",
    account_table_id: "1", account_row_id: "2", iban_column_id: "3", currency_column_id: "4",
    ledger_start_date: "2026-10-14", sources: [{ id: "9007199254740997", revision: "9007199254740999",
      kind: 2, table_id: "42", amount_column_id: "5", date_column_id: "6", reference_column_id: "",
      counterparty_column_id: "", account_column_id: "", currency_column_id: "", credit_column_id: "", flow: 2 }] };
  const binding = parseBankBinding(saved);
  assert.equal(binding.revision, "9007199254740995");
  assert.equal(binding.sources[0].revision, "9007199254740999");
  assert.throws(() => parseBankBinding({ ...saved, revision: 9007199254740995 }));
  assert.throws(() => parseBankBinding({ ...saved, sources: [{ ...saved.sources[0], revision: "" }] }));
});
