import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type * as SingleEntry from "./singleEntryAccounting.ts";
import { loadSource } from "../test/loadSource.ts";
const singleEntry = loadSource("lib/singleEntryAccounting.ts") as typeof SingleEntry;

const cash = { target: singleEntry.LineTarget.CashAccount, item_id: "2", transfer_reference: "", category_id: "", amount_eur: "100.01", amount: "", quantity: "" } as const;
const sale = { ...cash, target: singleEntry.LineTarget.Category, item_id: "", category_id: "9007199254740997" } as const;
const posting: SingleEntry.Posting = {
  id: "9007199254740993", period_id: "1", booked_on: "2026-10-01", document_number: "0000123", description: "Payment",
  kind: singleEntry.PostingKind.Ordinary, lines: [cash, sale], exchange_rate: "", exchange_rate_evidence: "",
  reverses_posting_id: "", closes_posting_id: "", source: null, created_at: "2026-10-01T12:00:00Z",
};

test("single-entry contracts preserve exact identifiers, decimals and document references", () => {
  const parsed = singleEntry.parsePosting(posting);
  assert.equal(parsed.id, "9007199254740993");
  assert.equal(parsed.document_number, "0000123");
  assert.equal(parsed.lines[0].amount_eur, "100.01");
  assert.throws(() => singleEntry.parsePosting({ ...posting, id: 9007199254740993 }));
  assert.throws(() => singleEntry.parsePosting({ ...posting, lines: [{ ...cash, amount_eur: 100.01 }] }));
  assert.throws(() => singleEntry.parsePosting({ ...posting, id: "9223372036854775808" }));
  assert.throws(() => singleEntry.parsePosting({ ...posting, lines: [{ ...cash, amount_eur: "0.001" }] }));
});

test("single-entry boundaries reject unknown states and incomplete source identities", () => {
  for (const kind of [0, 999, "1"]) assert.throws(() => singleEntry.parsePosting({ ...posting, kind }));
  for (const target of [0, 999]) assert.throws(() => singleEntry.parsePosting({ ...posting, lines: [{ ...cash, target }] }));
  assert.throws(() => singleEntry.parsePosting({ ...posting, source: { table_id: "1", record_id: "2" } }));
  assert.equal(singleEntry.parsePosting(posting).lines[1].category_id, "9007199254740997");
  assert.throws(() => singleEntry.parsePosting({ ...posting, lines: [{ ...sale, category_id: 999 }] }));
  assert.throws(() => singleEntry.parsePosting({ ...posting, lines: [{ ...sale, category_id: "services" }] }));
  assert.throws(() => singleEntry.parseWorkspace({ periods: [], cash_accounts: [], entries: [], obligations: [], register_items: [] }));
});

test("accounting settings preserve the reopening switch and optimistic revision", () => {
  assert.deepEqual(singleEntry.parseSettings({ revision: "", allow_reopening: false }), { revision: "", allow_reopening: false });
  assert.deepEqual(singleEntry.parseSettings({ revision: "4", allow_reopening: true }), { revision: "4", allow_reopening: true });
  assert.throws(() => singleEntry.parseSettings({ revision: "4", allow_reopening: "false" }));
  assert.throws(() => singleEntry.parseSettings({ revision: 4, allow_reopening: false }));
});

test("categories retain their kind, statement line and archive flag", () => {
  const category: SingleEntry.Category = { id: "7", name: "Consulting", kind: singleEntry.CategoryKind.Income, statement_item: singleEntry.StatementItem.ProductsAndServices, archived: false, revision: "2" };
  assert.deepEqual(singleEntry.parseCategory(category), category);
  assert.throws(() => singleEntry.parseCategory({ ...category, revision: 2 }));
  assert.throws(() => singleEntry.parseCategory({ ...category, revision: "" }));
  assert.deepEqual(singleEntry.parseCategory({ ...category, statement_item: 0, archived: true }), { ...category, statement_item: 0, archived: true });
  assert.throws(() => singleEntry.parseCategory({ ...category, kind: 0 }));
  assert.throws(() => singleEntry.parseCategory({ ...category, kind: 3 }));
  assert.throws(() => singleEntry.parseCategory({ ...category, archived: "false" }));
});

test("classes retain their book and statement line", () => {
  const value: SingleEntry.BookClass = { id: "4", name: "Goods", book: singleEntry.ClassBook.Register, statement_item: singleEntry.StatementItem.InventoryGoods, archived: false, revision: "1" };
  assert.deepEqual(singleEntry.parseBookClass(value), value);
  assert.throws(() => singleEntry.parseBookClass({ ...value, book: 0 }));
  assert.throws(() => singleEntry.parseBookClass({ ...value, statement_item: 0 }), "a class always feeds a statement line");
  assert.throws(() => singleEntry.parseBookClass({ ...value, revision: "" }));
});

test("revaluation rules name exactly one foreign account or class", () => {
  const rule: SingleEntry.RevaluationRule = { id: "3", revision: "1", cash_account_id: "5", class_id: "", mode: singleEntry.RevaluationMode.Automatic, reason: "",
    rate_policy: singleEntry.RatePolicy.Published, rate_source: "ecb", gain_category_id: "6", loss_category_id: "7" };
  assert.deepEqual(singleEntry.parseRevaluationRule(rule), rule);
  const advance = { ...rule, cash_account_id: "", class_id: "9", mode: singleEntry.RevaluationMode.NotApplicable, reason: "Settled by delivery", rate_policy: 0, rate_source: "", gain_category_id: "", loss_category_id: "" };
  assert.deepEqual(singleEntry.parseRevaluationRule(advance), advance);
  assert.throws(() => singleEntry.parseRevaluationRule({ ...rule, class_id: "9" }));
  assert.throws(() => singleEntry.parseRevaluationRule({ ...rule, cash_account_id: "" }));
  assert.throws(() => singleEntry.parseRevaluationRule({ ...rule, mode: 0 }));
  assert.throws(() => singleEntry.parseRevaluationRule({ ...rule, rate_policy: 3 }));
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
  const statement: SingleEntry.Statements = { period: { id: "3", starts_on: "2025-01-01", ends_on: "2025-12-31", state: 2, closed_at: "2026-03-01T00:00:00Z" }, final: true, income_and_expenses: [], assets_and_liabilities: [line, { ...line, item: singleEntry.StatementItem.TotalAssets, form_row: 15 }], categories: [], cash_balance_eur: "123456789.01", bank_balance_eur: "0", transfers_in_transit_eur: "0", fingerprint: "closed", generated_at: "2026-03-01T00:00:00Z" };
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

test("money in transit and foreign lines keep signed EUR and currency amounts", () => {
  const transit = { ...cash, target: singleEntry.LineTarget.Transit, item_id: "", transfer_reference: "TRANSFER/2025/9", amount_eur: "-100.01" };
  const usd = { ...cash, amount_eur: "90", amount: "100" };
  const value = { ...posting, kind: singleEntry.PostingKind.Opening, booked_on: "2026-01-01", lines: [transit, usd], exchange_rate_evidence: "ECB 2025-12-31" };
  assert.deepEqual(singleEntry.parsePosting(value), value);
  const register = { ...cash, target: singleEntry.LineTarget.RegisterItem, item_id: "7", amount_eur: "-10", quantity: "-2" };
  assert.deepEqual(singleEntry.parsePosting({ ...posting, lines: [register] }).lines[0], register);
});

test("single-entry dates stay canonical at the response boundary", () => {
  for (const booked_on of ["01-10-2026", "2026-02-30", "2026-13-01"]) {
    assert.throws(() => singleEntry.parsePosting({ ...posting, booked_on }));
  }
  assert.equal(singleEntry.parsePosting({ ...posting, booked_on: "2024-02-29" }).booked_on, "2024-02-29");
  assert.throws(() => singleEntry.parsePosting({ ...posting, created_at: "2026-10-01 12:00" }));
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

test("closing operations keep the posting they complete", () => {
  const closing = { ...posting, kind: singleEntry.PostingKind.Closing, lines: [sale], booked_on: "2026-12-31", closes_posting_id: "41" };
  assert.deepEqual(singleEntry.parsePosting(closing), closing);
  assert.throws(() => singleEntry.parsePosting({ ...closing, closes_posting_id: 41 }));
});

test("book summaries, checklists and counts keep exact amounts", () => {
  const line = { book: singleEntry.BookKind.Register, item_id: "7", label: "STOCK Goods", currency: "EUR", opening: "50", increases: "5", decreases: "10", closing: "45",
    opening_eur: "50", increases_eur: "5", decreases_eur: "10", closing_eur: "45", quantity_unit: "pcs", opening_quantity: "10", closing_quantity: "9",
    class_id: "4", counterparty: "", statement_item: singleEntry.StatementItem.InventoryGoods };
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

test("offsets are ordinary postings and batch results name their kind", () => {
  const receivable = { ...cash, target: singleEntry.LineTarget.Obligation, item_id: "9007199254740993", amount_eur: "-100" };
  const payable = { ...receivable, item_id: "9007199254740994" };
  const value = { ...posting, lines: [receivable, payable] };
  assert.deepEqual(singleEntry.parsePosting(value), value);
  const result = singleEntry.parseExecuteBatchResponse({ results: [{ result: { Posting: value } }] });
  assert.deepEqual(result.results[0], { result: { Posting: value } });
  assert.throws(() => singleEntry.parseExecuteBatchResponse({ results: [{ result: { posting: value } }] }));
  assert.throws(() => singleEntry.parseExecuteBatchResponse({ results: [{ result: { Entry: value } }] }));
  assert.throws(() => singleEntry.parseExecuteBatchResponse({ results: [{ result: { Posting: value, Obligation: {} } }] }));
  assert.throws(() => singleEntry.parseExecuteBatchResponse({ results: [{ result: null }] }));
});

test("workflow contracts retain column identity and exact constants", () => {
  const line = { target: singleEntry.LineTarget.Category, item: null, category_id: "9007199254740996", amount_eur: { column_id: "", constant: "123456789.01" }, amount: null, quantity: null, negate: true };
  const workflow: SingleEntry.TableWorkflow = { table_id: "9007199254740993", revision: "2", enabled: true, operation: singleEntry.WorkflowOperation.Post,
    posting_column_id: "9007199254740994", fields: [{ field: singleEntry.WorkflowField.Document, value: { column_id: "9007199254740995", constant: "" } }], lines: [line] };
  assert.deepEqual(singleEntry.parseTableWorkflow(workflow), workflow);
  assert.throws(() => singleEntry.parseTableWorkflow({ ...workflow, operation: 999 }));
  assert.throws(() => singleEntry.parseTableWorkflow({ ...workflow, fields: [{ field: 999, value: { column_id: "1", constant: "" } }] }));
  assert.throws(() => singleEntry.parseTableWorkflow({ ...workflow, lines: [{ ...line, target: 999 }] }));
  assert.throws(() => singleEntry.parseTableWorkflow({ ...workflow, lines: [{ ...line, category_id: 5 }] }));
  assert.throws(() => singleEntry.parseTableWorkflow({ ...workflow, lines: [{ ...line, negate: "true" }] }));
  assert.throws(() => singleEntry.parseTableWorkflow({ ...workflow, posting_column_id: 9007199254740994 }));
  const unset = { ...workflow, revision: "", enabled: false, operation: 0, posting_column_id: "", fields: [], lines: [] };
  assert.deepEqual(singleEntry.parseTableWorkflow(unset), unset);
});

test("obligations retain the original date and selected statement item", () => {
  const obligation: SingleEntry.Obligation = { id: "1", revision: "1", kind: singleEntry.ObligationKind.Receivable, document_number: "2025/001", counterparty: "Customer", issued_on: "2025-10-01", due_on: "2025-11-01", description: "", currency: "EUR", outstanding: "100", outstanding_eur: "100", source: null, class_id: "2", statement_item: singleEntry.StatementItem.FinancialAssets };
  assert.deepEqual(singleEntry.parseObligation(obligation), obligation);
  assert.throws(() => singleEntry.parseObligation({ ...obligation, statement_item: 999 }));
  assert.throws(() => singleEntry.parseObligation({ ...obligation, outstanding: 100 }));
  assert.throws(() => singleEntry.parseObligation({ ...obligation, issued_on: "01-10-2025" }));
});

test("changing a table operation clears incompatible mappings and never selects real items", () => {
  const workflow = loadSource("lib/singleEntryWorkflows.ts") as typeof import("./singleEntryWorkflows");
  const source = { ...workflow.newWorkflow("17", singleEntry.WorkflowOperation.Post), revision: "3", posting_column_id: "8", enabled: true };
  assert.equal(source.lines.length, 2);
  const next = workflow.changeWorkflowOperation(source, singleEntry.WorkflowOperation.Reverse);
  assert.equal(next.table_id, "17");
  assert.equal(next.revision, "3");
  assert.equal(next.posting_column_id, "8");
  assert.equal(next.enabled, true);
  assert.deepEqual(next.lines, []);
  for (const operation of Object.values(singleEntry.WorkflowOperation)) {
    const draft = workflow.newWorkflow("17", operation);
    assert.equal(draft.enabled, false);
    assert.deepEqual(draft.fields.map(value => value.field), workflow.requiredWorkflowFields(operation, draft.lines.length > 0));
    assert.ok(draft.fields.every(value => !value.value?.column_id));
    assert.ok(draft.lines.every(line => !line.item?.column_id && !line.item?.constant));
  }
});

test("workflow lines follow the server's binding rules", () => {
  const workflow = loadSource("lib/singleEntryWorkflows.ts") as typeof import("./singleEntryWorkflows");
  const { LineTarget, WorkflowField: F, WorkflowOperation: O } = singleEntry;
  assert.equal(workflow.newWorkflowLine(O.Post, LineTarget.Category).item, null);
  assert.equal(workflow.newWorkflowLine(O.SaveObligation, LineTarget.Obligation).item, null);
  assert.deepEqual(workflow.newWorkflowLine(O.Post, LineTarget.Obligation).item, { column_id: "", constant: "" });
  assert.equal(workflow.newWorkflowLine(O.Post, LineTarget.CashAccount).category_id, "");
  assert.equal(workflow.newWorkflow("1", O.Post).lines[1].category_id, "", "the user chooses the profile's category");
  assert.ok(!workflow.requiredWorkflowFields(O.SaveObligation, false).includes(F.Period));
  assert.ok(workflow.requiredWorkflowFields(O.SaveObligation, true).includes(F.Kind));
  assert.ok(workflow.requiredWorkflowFields(O.Post, true).includes(F.Description), "every posting needs a description");
  assert.ok(workflow.requiredWorkflowFields(O.SaveObligation, true).includes(F.Description));
  assert.ok(!workflow.requiredWorkflowFields(O.SaveObligation, false).includes(F.Description));
  assert.ok(workflow.workflowFields[O.SaveObligation].includes(F.IssueDate));
  assert.ok(!workflow.workflowFields[O.Post].includes(F.IssueDate));
  assert.ok(!workflow.requiredWorkflowFields(O.SaveObligation, true).includes(F.IssueDate), "the posting date is the issue date unless bound separately");
  assert.equal(workflow.workflowChoices(F.Kind)!.choices.Reversal, undefined);
  assert.equal(workflow.workflowChoices(F.Kind)!.choices.Revaluation, undefined);
  assert.equal(workflow.workflowChoices(F.ObligationKind)!.choices.Payable, singleEntry.ObligationKind.Payable);
});

test("the unclassified difference is money less income plus expense in exact cents", () => {
  const drafts = loadSource("lib/singleEntryDrafts.ts") as typeof import("./singleEntryDrafts");
  const { CategoryKind, LineTarget } = singleEntry;
  const categories: SingleEntry.Category[] = [
    { id: "1", name: "Sales", kind: CategoryKind.Income, statement_item: 0, archived: false, revision: "1" },
    { id: "2", name: "Services", kind: CategoryKind.Expense, statement_item: 0, archived: false, revision: "1" },
  ];
  const line = (target: SingleEntry.LineTarget, amount_eur: string, category_id = "") => ({ ...drafts.newLine(target), category_id, amount_eur });
  assert.equal(drafts.unclassified([line(LineTarget.CashAccount, "120"), line(LineTarget.Category, "100", "1")], categories), "20");
  assert.equal(drafts.unclassified([line(LineTarget.CashAccount, "-0.1"), line(LineTarget.Category, "0.10", "2")], categories), "0");
  assert.equal(drafts.unclassified([line(LineTarget.Obligation, "100"), line(LineTarget.Category, "100", "1")], categories), "-100");
  assert.equal(drafts.unclassified([line(LineTarget.CashAccount, "50"), line(LineTarget.Category, "50")], categories), "50", "a line without a category classifies nothing");
  assert.equal(drafts.unclassified([line(LineTarget.Transit, "-0.05")], categories), "-0.05");
  assert.throws(() => drafts.unclassified([line(LineTarget.CashAccount, "1.001")], categories));
});

test("standard categories feed only statement lines the server accepts for their kind", () => {
  const drafts = loadSource("lib/singleEntryDrafts.ts") as typeof import("./singleEntryDrafts");
  assert.equal(drafts.standardCategories.length, 11);
  assert.equal(new Set(drafts.standardCategories.map(value => value.label)).size, 11);
  for (const value of drafts.standardCategories) {
    assert.ok(value.statement_item === 0 || drafts.categoryStatementItems[value.kind].includes(value.statement_item), value.label);
  }
  assert.deepEqual(drafts.standardCategories.filter(value => value.statement_item === 0).map(value => value.kind), [singleEntry.CategoryKind.Income, singleEntry.CategoryKind.Expense]);
});
