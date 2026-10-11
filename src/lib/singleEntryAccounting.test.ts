import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type * as SingleEntry from "./singleEntryAccounting.ts";
import { loadSource } from "../test/loadSource.ts";
const singleEntry = loadSource("lib/singleEntryAccounting.ts") as typeof SingleEntry;

const entry: SingleEntry.JournalEntry = {
  id: "9007199254740993", period_id: "1", booked_on: "2026-10-01", document_number: "0000123", description: "Payment",
  kind: singleEntry.EntryKind.Receipt, cash_account_id: "2", amount: "100.01", amount_eur: "100.01",
  exchange_rate: "1", exchange_rate_evidence: "", allocations: [{ category: singleEntry.TaxCategory.ProductsAndServices, amount_eur: "100.01" }],
  transfer_reference: "", reverses_entry_id: "", obligation_id: "", source: null, created_at: "2026-10-01T12:00:00Z",
  closing_case: 0, closes_entry_id: "",
};

test("single-entry contracts preserve exact identifiers, decimals and document references", () => {
  const parsed = singleEntry.parseJournalEntry(entry);
  assert.equal(parsed.id, "9007199254740993");
  assert.equal(parsed.document_number, "0000123");
  assert.equal(parsed.amount_eur, "100.01");
  assert.throws(() => singleEntry.parseJournalEntry({ ...entry, id: 9007199254740993 }));
  assert.throws(() => singleEntry.parseJournalEntry({ ...entry, amount_eur: 100.01 }));
  assert.throws(() => singleEntry.parseJournalEntry({ ...entry, id: "9223372036854775808" }));
  assert.throws(() => singleEntry.parseJournalEntry({ ...entry, amount_eur: "0.001" }));
});

test("single-entry boundaries reject unknown states and incomplete source identities", () => {
  for (const kind of [0, 999, "1"]) assert.throws(() => singleEntry.parseJournalEntry({ ...entry, kind }));
  assert.throws(() => singleEntry.parseJournalEntry({ ...entry, source: { table_id: "1", record_id: "2" } }));
  assert.throws(() => singleEntry.parseJournalEntry({ ...entry, allocations: [{ category: 999, amount_eur: "100.01" }] }));
  assert.throws(() => singleEntry.parseWorkspace({ periods: [], cash_accounts: [], entries: [], obligations: [], register_items: [] }));
});

test("accounting settings preserve the reopening switch and optimistic revision", () => {
  assert.deepEqual(singleEntry.parseSettings({ revision: "", allow_reopening: false }), { revision: "", allow_reopening: false });
  assert.deepEqual(singleEntry.parseSettings({ revision: "4", allow_reopening: true }), { revision: "4", allow_reopening: true });
  assert.throws(() => singleEntry.parseSettings({ revision: "4", allow_reopening: "false" }));
  assert.throws(() => singleEntry.parseSettings({ revision: 4, allow_reopening: false }));
});

test("bank account responses retain the selected statement category", () => {
  const account = { id: "1", name: "Term deposit", kind: 2, currency: "EUR", iban: "", balance: "10000", balance_eur: "10000", statement_item: singleEntry.StatementItem.FinancialAssets };
  assert.deepEqual(singleEntry.parseCashAccount(account), account);
  assert.throws(() => singleEntry.parseCashAccount({ ...account, statement_item: 999 }));
});

test("comparatives preserve exact amounts and the destination revision when importing a closed statement", () => {
  const drafts = loadSource("lib/singleEntryDrafts.ts") as typeof import("./singleEntryDrafts");
  const current: SingleEntry.Comparatives = { period_id: "8", revision: "2", previous_starts_on: "2025-01-01", previous_ends_on: "2025-12-31", source_reference: "Previous books", balances: [], omitted: false };
  const line = { item: singleEntry.StatementItem.Cash, amount_eur: "123456789.01", previous_amount_eur: "7", form_row: 10 };
  const statement: SingleEntry.Statements = { period: { id: "3", starts_on: "2025-01-01", ends_on: "2025-12-31", state: 2, closed_at: "2026-03-01T00:00:00Z" }, final: true, income_and_expenses: [], assets_and_liabilities: [line, { ...line, item: singleEntry.StatementItem.TotalAssets, form_row: 15 }], tax_categories: [], cash_balance_eur: "123456789.01", bank_balance_eur: "0", transfers_in_transit_eur: "0", fingerprint: "closed", generated_at: "2026-03-01T00:00:00Z" };
  const result = drafts.importedComparatives(current, statement, "2025 books");
  assert.equal(result.period_id, "8");
  assert.equal(result.revision, "2");
  assert.deepEqual(result.balances, [{ ...line, previous_amount_eur: "" }]);
  assert.deepEqual(singleEntry.parseComparatives(result), result);
  assert.throws(() => drafts.importedComparatives(current, { ...statement, final: false }, "2025 books"));
  assert.throws(() => singleEntry.parseComparatives({ ...result, previous_ends_on: "31-12-2025" }));
  const omitted = drafts.preparedComparatives({ ...result, omitted: true });
  assert.equal(omitted.period_id, "8");
  assert.equal(omitted.revision, "2");
  assert.equal(omitted.previous_starts_on, "");
  assert.equal(omitted.previous_ends_on, "");
  assert.deepEqual(omitted.balances, []);
  assert.deepEqual(singleEntry.parseComparatives(omitted), omitted);
  assert.throws(() => singleEntry.parseComparatives({ ...result, omitted: true }));
  assert.throws(() => singleEntry.parseComparatives({ ...omitted, omitted: false }));
  assert.equal(drafts.importedComparatives(omitted, statement, "2025 books").omitted, false);
  assert.equal(result.balances[0].amount_eur, "123456789.01");
});

test("opening and correcting money in transit retain signed EUR values without a cash account", () => {
  for (const kind of [singleEntry.EntryKind.OpeningTransfer, singleEntry.EntryKind.TransferAdjustment]) {
    const value = { ...entry, kind, cash_account_id: "", booked_on: kind === singleEntry.EntryKind.OpeningTransfer ? "2026-01-01" : "2026-10-01", amount: "-100.01", amount_eur: "-100.01", allocations: [], transfer_reference: "TRANSFER/2025/9" };
    assert.deepEqual(singleEntry.parseJournalEntry(value), value);
  }
});

test("single-entry dates stay canonical at the response boundary", () => {
  for (const booked_on of ["01-10-2026", "2026-02-30", "2026-13-01"]) {
    assert.throws(() => singleEntry.parseJournalEntry({ ...entry, booked_on }));
  }
  assert.equal(singleEntry.parseJournalEntry({ ...entry, booked_on: "2024-02-29" }).booked_on, "2024-02-29");
  assert.throws(() => singleEntry.parseJournalEntry({ ...entry, created_at: "2026-10-01 12:00" }));
});

test("single-entry client enum values match the protobuf contract", () => {
  const proto = readFileSync(new URL("../../../common/proto/single_entry_accounting.proto", import.meta.url), "utf8");
  for (const [, name, body] of proto.matchAll(/enum (\w+)\s*\{([^}]+)\}/g)) {
    const exported = (singleEntry as Record<string, unknown>)[name] as Record<string, number>;
    assert.ok(exported, name);
    const prefix = name.replace(/([a-z])([A-Z])/g, "$1_$2").toUpperCase() + "_";
    const expected = Object.fromEntries([...body.matchAll(/(\w+)\s*=\s*(\d+)\s*;/g)].filter(([, , value]) => value !== "0").map(([, field, value]) => {
      const key = field.slice(prefix.length).toLowerCase().split("_").map((part) => part[0].toUpperCase() + part.slice(1)).join("");
      return [key, Number(value)];
    }));
    assert.deepEqual(exported, expected, name);
  }
});

test("every single-entry RPC has a typed Tauri command and a client API call", () => {
  const proto = readFileSync(new URL("../../../common/proto/single_entry_accounting.proto", import.meta.url), "utf8");
  const bridge = readFileSync(new URL("../../src-tauri/src/commands/single_entry_accounting.rs", import.meta.url), "utf8");
  const commands = readFileSync(new URL("../../src-tauri/src/lib.rs", import.meta.url), "utf8");
  const api = readFileSync(new URL("../api/tauri.ts", import.meta.url), "utf8");
  for (const [, method, request, response] of proto.matchAll(/rpc (\w+)\((\w+)\) returns \((\w+)\);/g)) {
    const command = "single_entry_" + method.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
    assert.ok(bridge.includes(`pub async fn ${command}(`), command);
    assert.ok(bridge.includes(`payload: api::${request}`), request);
    assert.ok(bridge.includes(`Result<api::${response}, String>`), response);
    assert.ok(commands.includes(`commands::single_entry_accounting::${command}`), command);
    assert.ok(api.includes(`singleEntry${method}: (payload: singleEntry.${request})`), method);
    assert.ok(api.includes(`.then(singleEntry.parse${response})`), response);
  }
});

test("closing operations keep their legal case and the settlement they close", () => {
  const closing = { ...entry, kind: singleEntry.EntryKind.ClosingAdjustment, cash_account_id: "", amount: "0", amount_eur: "0", booked_on: "2026-12-31",
    closing_case: singleEntry.ClosingCase.Offset, closes_entry_id: "41" };
  assert.deepEqual(singleEntry.parseJournalEntry(closing), closing);
  assert.throws(() => singleEntry.parseJournalEntry({ ...closing, closing_case: 99 }));
  assert.throws(() => singleEntry.parseJournalEntry({ ...closing, closes_entry_id: 41 }));
  assert.deepEqual(singleEntry.closingCasesForObligation(singleEntry.ObligationKind.Payable), [singleEntry.ClosingCase.Offset, singleEntry.ClosingCase.Other]);
  assert.ok(singleEntry.closingCasesForRegister(singleEntry.RegisterKind.TangibleAsset, singleEntry.RegisterMovementKind.Depreciation).includes(singleEntry.ClosingCase.FundedAssetDepreciation));
  assert.deepEqual(singleEntry.closingCasesForRegister(singleEntry.RegisterKind.InventoryGoods, singleEntry.RegisterMovementKind.Acquisition), [singleEntry.ClosingCase.Other]);
});

test("book summaries, checklists and counts keep exact amounts", () => {
  const line = { book: singleEntry.BookKind.Register, item_id: "7", label: "STOCK Goods", currency: "EUR", opening: "50", increases: "5", decreases: "10", closing: "45",
    opening_eur: "50", increases_eur: "5", decreases_eur: "10", closing_eur: "45", quantity_unit: "pcs", opening_quantity: "10", closing_quantity: "9",
    register_kind: singleEntry.RegisterKind.InventoryGoods, obligation_class: 0, counterparty: "", statement_item: singleEntry.StatementItem.InventoryGoods };
  assert.deepEqual(singleEntry.parseBookSummary({ period: null, lines: [line] }).lines[0], line);
  assert.deepEqual(singleEntry.parseBookSummary({ period: null, lines: [{ ...line, book: singleEntry.BookKind.CashAccount, opening_quantity: "", closing_quantity: "" }] }).lines[0].opening_quantity, "");
  assert.throws(() => singleEntry.parseBookSummary({ period: null, lines: [{ ...line, closing_eur: 45 }] }));
  const checklist = { checks: [{ kind: singleEntry.ClosingCheckKind.InventoryAgrees, blocking: true, passed: false, items: ["STOCK Goods"] }] };
  assert.deepEqual(singleEntry.parseClosingChecklist(checklist), checklist);
  assert.throws(() => singleEntry.parseClosingChecklist({ checks: [{ ...checklist.checks[0], kind: 0 }] }));
  const count = { id: "3", period_id: "1", counted_on: "2026-12-31", document_number: "INV-1", responsible: "Store keeper", note: "", created_at: "2026-12-31T10:00:00Z",
    lines: [{ item_id: "7", book_quantity: "9", book_value_eur: "45", counted_quantity: "8", counted_value_eur: "40" }] };
  assert.deepEqual(singleEntry.parseInventoryCount(count), count);
  assert.throws(() => singleEntry.parseInventoryCount({ ...count, lines: [{ ...count.lines[0], counted_value_eur: "40.001" }] }));
});

test("noncash settlement responses retain zero cash and explicit tax effects", () => {
  const value = { ...entry, kind: singleEntry.EntryKind.NoncashSettlement, cash_account_id: "", amount: "0", amount_eur: "0", obligation_id: "9007199254740993" };
  assert.deepEqual(singleEntry.parseJournalEntry(value), value);
  const result = singleEntry.parseExecuteBatchResponse({ results: [{ result: { Entry: value } }] });
  assert.deepEqual(result.results[0], { result: { Entry: value } });
  assert.throws(() => singleEntry.parseExecuteBatchResponse({ results: [{ result: { entry: value } }] }));
  assert.throws(() => singleEntry.parseExecuteBatchResponse({ results: [{ result: { Entry: value, Obligation: {} } }] }));
  assert.throws(() => singleEntry.parseExecuteBatchResponse({ results: [{ result: null }] }));
});

test("workflow contracts retain column identity and exact constants", () => {
  const workflow: SingleEntry.TableWorkflow = { table_id: "9007199254740993", revision: "2", enabled: true, operation: singleEntry.WorkflowOperation.PostEntry,
    posting_column_id: "9007199254740994", fields: [{ field: singleEntry.WorkflowField.AmountEur, value: { column_id: "", constant: "123456789.01" } }], allocations: [] };
  assert.deepEqual(singleEntry.parseTableWorkflow(workflow), workflow);
  assert.throws(() => singleEntry.parseTableWorkflow({ ...workflow, operation: 999 }));
  assert.throws(() => singleEntry.parseTableWorkflow({ ...workflow, fields: [{ field: 999, value: { column_id: "1", constant: "" } }] }));
  assert.throws(() => singleEntry.parseTableWorkflow({ ...workflow, posting_column_id: 9007199254740994 }));
  const unset = { ...workflow, revision: "", enabled: false, operation: 0, posting_column_id: "", fields: [] };
  assert.deepEqual(singleEntry.parseTableWorkflow(unset), unset);
});

test("opening obligations retain the original date and selected statement item", () => {
  const obligation: SingleEntry.Obligation = { id: "1", revision: "1", kind: singleEntry.ObligationKind.Receivable, document_number: "2025/001", counterparty: "Customer", issued_on: "2025-10-01", due_on: "2025-11-01", description: "", currency: "EUR", amount: "100", amount_eur: "100", outstanding: "100", outstanding_eur: "100", allocations: [], source: null, exchange_rate: "1", exchange_rate_evidence: "", classification: singleEntry.ObligationClass.Loan, statement_item: singleEntry.StatementItem.FinancialAssets, opening_period_id: "2" };
  assert.deepEqual(singleEntry.parseObligation(obligation), obligation);
  assert.throws(() => singleEntry.parseObligation({ ...obligation, statement_item: 999 }));
  assert.throws(() => singleEntry.parseObligation({ ...obligation, opening_period_id: 2 }));
  assert.throws(() => singleEntry.parseObligation({ ...obligation, issued_on: "01-10-2025" }));
});

test("changing a table operation clears incompatible mappings and never selects real accounts", () => {
  const workflow = loadSource("lib/singleEntryWorkflows.ts") as typeof import("./singleEntryWorkflows");
  const source = { ...workflow.newWorkflow("17", singleEntry.WorkflowOperation.PostEntry), revision: "3", posting_column_id: "8", enabled: true,
    allocations: [{ category: singleEntry.TaxCategory.ProductsAndServices, value: { column_id: "9", constant: "" } }] };
  const next = workflow.changeWorkflowOperation(source, singleEntry.WorkflowOperation.ReverseEntry);
  assert.equal(next.table_id, "17");
  assert.equal(next.revision, "3");
  assert.equal(next.posting_column_id, "8");
  assert.equal(next.enabled, true);
  assert.deepEqual(next.allocations, []);
  assert.equal(next.fields.some(value => value.field === singleEntry.WorkflowField.CashAccount), false);
  for (const operation of Object.values(singleEntry.WorkflowOperation)) {
    const draft = workflow.newWorkflow("17", operation);
    assert.equal(draft.enabled, false);
    assert.deepEqual(draft.fields.map(value => value.field), workflow.requiredWorkflowFields[operation]);
    assert.ok(draft.fields.every(value => !value.value?.column_id));
  }
});

test("company table workflows can post opening transit and later corrections without settling a debt", () => {
  const workflow = loadSource("lib/singleEntryWorkflows.ts") as typeof import("./singleEntryWorkflows");
  const choices = workflow.workflowChoices(singleEntry.WorkflowOperation.PostEntry, singleEntry.WorkflowField.Kind)!;
  assert.equal(choices.choices.OpeningTransfer, singleEntry.EntryKind.OpeningTransfer);
  assert.equal(choices.choices.TransferAdjustment, singleEntry.EntryKind.TransferAdjustment);
  assert.ok(workflow.workflowFields[singleEntry.WorkflowOperation.PostEntry].includes(singleEntry.WorkflowField.TransferReference));
  const settlement = workflow.workflowChoices(singleEntry.WorkflowOperation.SettleObligation, singleEntry.WorkflowField.Kind)!;
  assert.equal(settlement.choices.OpeningTransfer, undefined);
  assert.equal(settlement.choices.TransferAdjustment, undefined);
});
