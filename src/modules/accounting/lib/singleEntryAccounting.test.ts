import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type * as SingleEntry from "./singleEntryAccounting.ts";
import { loadSource } from "../../../shared/test/loadSource.ts";
const singleEntry = loadSource("modules/accounting/lib/singleEntryAccounting.ts") as typeof SingleEntry;

const cash = { target: singleEntry.LineTarget.CashAccount, item_id: "2", transfer_reference: "", category_id: "", amount_accounting: { amount: "100.01", currency: "EUR" }, amount: null, quantity: "" } as const;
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
  assert.equal(parsed.lines[0].amount_accounting?.amount, "100.01");
  assert.equal(parsed.lines[0].amount_accounting?.currency, "EUR");
  for (const amount_accounting of ["100.01", { amount: "100.01" }, { amount: "100.01", currency: "eur" }]) {
    assert.throws(() => singleEntry.parsePosting({ ...posting, lines: [{ ...cash, amount_accounting }] }));
  }
  assert.equal(singleEntry.parsePosting({ ...posting, lines: [{ ...cash, amount_accounting: null }] }).lines[0].amount_accounting, null);
  assert.throws(() => singleEntry.parsePosting({ ...posting, id: 9007199254740993 }));
  assert.throws(() => singleEntry.parsePosting({ ...posting, lines: [{ ...cash, amount_accounting: 100.01 }] }));
  assert.throws(() => singleEntry.parsePosting({ ...posting, id: "9223372036854775808" }));
  assert.throws(() => singleEntry.parsePosting({ ...posting, lines: [{ ...cash, amount_accounting: { amount: "1,5", currency: "EUR" } }] }));
  assert.equal(singleEntry.parsePosting({ ...posting, lines: [{ ...cash, amount_accounting: { amount: "0.001", currency: "EUR" } }] }).lines[0].amount_accounting?.amount, "0.001",
    "the precision follows the accounting currency, which the server enforces");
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

test("accounting settings preserve the reopening switch, transit line and optimistic revision", () => {
  assert.deepEqual(singleEntry.parseSettings({ revision: "", allow_reopening: false, transit_line_id: "" }), { revision: "", allow_reopening: false, transit_line_id: "" });
  assert.deepEqual(singleEntry.parseSettings({ revision: "4", allow_reopening: true, transit_line_id: "21" }), { revision: "4", allow_reopening: true, transit_line_id: "21" });
  assert.throws(() => singleEntry.parseSettings({ revision: "4", allow_reopening: "false", transit_line_id: "" }));
  assert.throws(() => singleEntry.parseSettings({ revision: 4, allow_reopening: false, transit_line_id: "" }));
  assert.throws(() => singleEntry.parseSettings({ revision: "4", allow_reopening: false, transit_line_id: 21 }));
  assert.throws(() => singleEntry.parseSettings({ revision: "4", allow_reopening: false }));
});

test("form lines are either detail lines with a section or totals with parts", () => {
  const detail: SingleEntry.FormLine = { id: "3", revision: "1", statement: singleEntry.Statement.IncomeAndExpenses, form_row: 3, label: "Other taxable income",
    section: singleEntry.LineSection.Income, parts: [], archived: false };
  const total: SingleEntry.FormLine = { ...detail, id: "4", form_row: 4, label: "Total income", section: 0, parts: [{ line_id: "3", subtract: false }, { line_id: "9007199254740993", subtract: true }] };
  assert.deepEqual(singleEntry.parseFormLine(detail), detail);
  assert.deepEqual(singleEntry.parseFormLine(total), total);
  assert.throws(() => singleEntry.parseFormLine({ ...detail, parts: total.parts }), "a detail line has no parts");
  assert.throws(() => singleEntry.parseFormLine({ ...total, parts: [] }), "a total has parts");
  assert.throws(() => singleEntry.parseFormLine({ ...detail, statement: 0 }));
  assert.throws(() => singleEntry.parseFormLine({ ...detail, section: 5 }));
  assert.throws(() => singleEntry.parseFormLine({ ...detail, form_row: 0 }));
  assert.throws(() => singleEntry.parseFormLine({ ...total, parts: [{ line_id: 3, subtract: false }] }));
});

test("categories retain their kind, statement line and archive flag", () => {
  const category: SingleEntry.Category = { id: "7", name: "Consulting", kind: singleEntry.CategoryKind.Income, line_id: "2", archived: false, revision: "2" };
  assert.deepEqual(singleEntry.parseCategory(category), category);
  assert.throws(() => singleEntry.parseCategory({ ...category, revision: 2 }));
  assert.throws(() => singleEntry.parseCategory({ ...category, revision: "" }));
  assert.deepEqual(singleEntry.parseCategory({ ...category, line_id: "", archived: true }), { ...category, line_id: "", archived: true });
  assert.throws(() => singleEntry.parseCategory({ ...category, line_id: 2 }));
  assert.throws(() => singleEntry.parseCategory({ ...category, kind: 0 }));
  assert.throws(() => singleEntry.parseCategory({ ...category, kind: 3 }));
  assert.throws(() => singleEntry.parseCategory({ ...category, archived: "false" }));
});

test("classes retain their book and statement line", () => {
  const value: SingleEntry.BookClass = { id: "4", name: "Goods", book: singleEntry.ClassBook.Register, line_id: "28", archived: false, revision: "1" };
  assert.deepEqual(singleEntry.parseBookClass(value), value);
  assert.throws(() => singleEntry.parseBookClass({ ...value, book: 0 }));
  assert.throws(() => singleEntry.parseBookClass({ ...value, line_id: "" }), "a class always feeds a statement line");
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

test("bank account responses retain the selected statement and overdraft lines", () => {
  const account = { id: "1", name: "Term deposit", kind: 2, currency: "EUR", iban: "", balance: { amount: "10000", currency: "EUR" }, balance_accounting: { amount: "10000", currency: "EUR" }, line_id: "15", overdraft_line_id: "" };
  assert.deepEqual(singleEntry.parseCashAccount(account), account);
  assert.deepEqual(singleEntry.parseCashAccount({ ...account, overdraft_line_id: "35" }).overdraft_line_id, "35");
  assert.throws(() => singleEntry.parseCashAccount({ ...account, line_id: "" }), "an account always feeds a statement line");
  assert.throws(() => singleEntry.parseCashAccount({ ...account, line_id: 15 }));
});

test("comparatives preserve exact amounts and the destination revision when importing a closed statement", () => {
  const drafts = loadSource("modules/accounting/lib/singleEntryDrafts.ts") as typeof import("./singleEntryDrafts");
  const current: SingleEntry.Comparatives = { period_id: "8", revision: "2", previous_starts_on: "2025-01-01", previous_ends_on: "2025-12-31", source_reference: "Previous books", balances: [], omitted: false };
  const { Statement, LineSection } = singleEntry;
  // The other profile's lines have their own identifiers; balances follow the label onto this profile's form.
  const lines: SingleEntry.FormLine[] = [
    { id: "50", revision: "1", statement: Statement.AssetsAndLiabilities, form_row: 2, label: "Cash", section: LineSection.Asset, parts: [], archived: false },
    { id: "51", revision: "1", statement: Statement.AssetsAndLiabilities, form_row: 1, label: "Loans", section: LineSection.Liability, parts: [], archived: false },
    { id: "52", revision: "1", statement: Statement.AssetsAndLiabilities, form_row: 3, label: "Total assets", section: 0, parts: [{ line_id: "50", subtract: false }], archived: false },
    { id: "53", revision: "1", statement: Statement.AssetsAndLiabilities, form_row: 4, label: "Old line", section: LineSection.Asset, parts: [], archived: true },
  ];
  const line = { line_id: "18", label: "Cash", total: false, amount_accounting: { amount: "123456789.01", currency: "EUR" }, previous_amount_accounting: { amount: "7", currency: "EUR" }, form_row: 10 };
  const statement: SingleEntry.Statements = { period: { id: "3", starts_on: "2025-01-01", ends_on: "2025-12-31", state: 2, closed_at: "2026-03-01T00:00:00Z" }, final: true, income_and_expenses: [],
    assets_and_liabilities: [line, { ...line, line_id: "35", label: "Loans", amount_accounting: { amount: "0", currency: "EUR" } }, { ...line, line_id: "22", label: "Total assets", total: true, form_row: 15 }],
    categories: [], cash_balance_accounting: { amount: "123456789.01", currency: "EUR" }, bank_balance_accounting: { amount: "0", currency: "EUR" }, transfers_in_transit_accounting: { amount: "0", currency: "EUR" }, fingerprint: "closed", generated_at: "2026-03-01T00:00:00Z", accounting_currency: "EUR" };
  assert.deepEqual(drafts.comparativeLines(lines).map(value => value.id), ["51", "50"], "current detail lines in form order");
  const result = drafts.importedComparatives(current, statement, "2025 books", lines, "EUR");
  assert.equal(result.period_id, "8");
  assert.equal(result.revision, "2");
  assert.deepEqual(result.balances, [{ ...line, line_id: "50", form_row: 2, previous_amount_accounting: null }, { ...line, line_id: "51", label: "Loans", amount_accounting: { amount: "0", currency: "EUR" }, form_row: 1, previous_amount_accounting: null }]);
  assert.deepEqual(singleEntry.parseComparatives(result), result);
  assert.throws(() => drafts.importedComparatives(current, { ...statement, final: false }, "2025 books", lines, "EUR"));
  assert.throws(() => drafts.importedComparatives(current, statement, "2025 books", lines, "CZK"), "comparatives come from books in the same currency");
  assert.throws(() => drafts.importedComparatives(current, statement, "2025 books", lines.slice(1), "EUR"), "a nonzero balance without a line is not dropped");
  assert.equal(drafts.importedComparatives(current, statement, "2025 books", lines.filter(value => value.id !== "51"), "EUR").balances.length, 1, "a zero balance may be left out");
  assert.throws(() => singleEntry.parseComparatives({ ...result, previous_ends_on: "31-12-2025" }));
  const prepared = drafts.preparedComparatives({ ...result, balances: [result.balances[0]] }, lines, "EUR");
  assert.deepEqual(prepared.balances.map(value => [value.line_id, value.amount_accounting?.amount]), [["51", "0"], ["50", "123456789.01"]]);
  const omitted = drafts.preparedComparatives({ ...result, omitted: true }, lines, "EUR");
  assert.equal(omitted.period_id, "8");
  assert.equal(omitted.revision, "2");
  assert.equal(omitted.previous_starts_on, "");
  assert.equal(omitted.previous_ends_on, "");
  assert.deepEqual(omitted.balances, []);
  assert.deepEqual(singleEntry.parseComparatives(omitted), omitted);
  assert.throws(() => singleEntry.parseComparatives({ ...result, omitted: true }));
  assert.throws(() => singleEntry.parseComparatives({ ...omitted, omitted: false }));
  assert.equal(drafts.importedComparatives(omitted, statement, "2025 books", lines, "EUR").omitted, false);
  assert.equal(result.balances[0].amount_accounting?.amount, "123456789.01");
});

test("money in transit and foreign lines keep signed EUR and currency amounts", () => {
  const transit = { ...cash, target: singleEntry.LineTarget.Transit, item_id: "", transfer_reference: "TRANSFER/2025/9", amount_accounting: { amount: "-100.01", currency: "EUR" } };
  const usd = { ...cash, amount_accounting: { amount: "90", currency: "EUR" }, amount: { amount: "100", currency: "USD" } };
  const value = { ...posting, kind: singleEntry.PostingKind.Opening, booked_on: "2026-01-01", lines: [transit, usd], exchange_rate_evidence: "ECB 2025-12-31" };
  assert.deepEqual(singleEntry.parsePosting(value), value);
  const register = { ...cash, target: singleEntry.LineTarget.RegisterItem, item_id: "7", amount_accounting: { amount: "-10", currency: "EUR" }, quantity: "-2" };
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
  const proto = readFileSync(new URL("../../../../../common/proto/single_entry_accounting.proto", import.meta.url), "utf8");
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
  const proto = readFileSync(new URL("../../../../../common/proto/single_entry_accounting.proto", import.meta.url), "utf8");
  const bridge = readFileSync(new URL("../../../../src-tauri/src/commands/single_entry_accounting.rs", import.meta.url), "utf8");
  const commands = readFileSync(new URL("../../../../src-tauri/src/lib.rs", import.meta.url), "utf8");
  const api = readFileSync(new URL("../api.ts", import.meta.url), "utf8");
  for (const [, method, request, response] of proto.matchAll(/rpc (\w+)\((\w+)\) returns \((\w+)\);/g)) {
    const command = "single_entry_" + method.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
    assert.ok(bridge.includes(`pub async fn ${command}(`), command);
    assert.ok(bridge.includes(`payload: api::${request}`), request);
    if (response === "ClosingChecklist") {
      // Unlike the book records, a shared WaitingRecord uses an int64 ID.
      const body = bridge.split(`pub async fn ${command}(`)[1].split("#[tauri::command]")[0];
      assert.ok(body.includes("Result<serde_json::Value, String>"));
      assert.ok(body.includes("json_with_string_ids(service"));
      assert.ok(body.includes(".get_closing_checklist(request)"));
    } else {
      assert.ok(bridge.includes(`Result<api::${response}, String>`), response);
    }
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
  const line = { book: singleEntry.BookKind.Register, item_id: "7", label: "STOCK Goods", currency: "EUR", opening: { amount: "50", currency: "EUR" }, increases: { amount: "5", currency: "EUR" }, decreases: { amount: "10", currency: "EUR" }, closing: { amount: "45", currency: "EUR" },
    opening_accounting: { amount: "50", currency: "EUR" }, increases_accounting: { amount: "5", currency: "EUR" }, decreases_accounting: { amount: "10", currency: "EUR" }, closing_accounting: { amount: "45", currency: "EUR" }, quantity_unit: "pcs", opening_quantity: "10", closing_quantity: "9",
    class_id: "4", counterparty: "", line_id: "28" };
  assert.deepEqual(singleEntry.parseBookSummary({ period: null, lines: [line], accounting_currency: "EUR" }).lines[0], line);
  assert.deepEqual(singleEntry.parseBookSummary({ period: null, lines: [{ ...line, book: singleEntry.BookKind.CashAccount, opening_quantity: "", closing_quantity: "" }], accounting_currency: "EUR" }).lines[0].opening_quantity, "");
  assert.throws(() => singleEntry.parseBookSummary({ period: null, lines: [{ ...line, closing_accounting: 45 }], accounting_currency: "EUR" }));
  assert.throws(() => singleEntry.parseBookSummary({ period: null, lines: [line] }), "the summary names its accounting currency");
  assert.equal(singleEntry.parseBookSummary({ period: null, lines: [{ ...line, closing_accounting: { amount: "45.125", currency: "KWD" } }], accounting_currency: "KWD" }).lines[0].closing_accounting?.amount, "45.125");
  const checklist = { checks: [{ kind: singleEntry.ClosingCheckKind.InventoryAgrees, blocking: true, passed: false, items: ["STOCK Goods"] }], waiting_records: [] };
  assert.deepEqual(singleEntry.parseClosingChecklist(checklist), checklist);
  assert.throws(() => singleEntry.parseClosingChecklist({ ...checklist, checks: [{ ...checklist.checks[0], kind: 0 }] }));
  const count = { id: "3", period_id: "1", counted_on: "2026-12-31", document_number: "INV-1", responsible: "Store keeper", note: "", created_at: "2026-12-31T10:00:00Z",
    lines: [{ item_id: "7", book_quantity: "9", book_value_accounting: { amount: "45", currency: "EUR" }, counted_quantity: "8", counted_value_accounting: { amount: "40", currency: "EUR" } }] };
  assert.deepEqual(singleEntry.parseInventoryCount(count), count);
  assert.throws(() => singleEntry.parseInventoryCount({ ...count, lines: [{ ...count.lines[0], counted_value_accounting: { amount: "40,5", currency: "EUR" } }] }));
});

test("period review keeps exact waiting record IDs, pinned dates and restricted entries", () => {
  const waiting = { table_name: "Invoice", record_id: "9223372036854775807", column_name: "Price", basis_date: "2026-11-25", reason: "Missing quote" };
  const restricted = { table_name: "", record_id: "0", column_name: "", basis_date: "", reason: "Restricted" };
  const result = { checks: [], waiting_records: [waiting, restricted] };
  assert.deepEqual(singleEntry.parseClosingChecklist(result), result);
  assert.throws(() => singleEntry.parseClosingChecklist({ checks: [], waiting_records: [{ ...waiting, record_id: 42 }] }));
  assert.throws(() => singleEntry.parseClosingChecklist({ checks: [], waiting_records: [{ ...waiting, basis_date: "2026-11-31" }] }));
});

test("offsets are ordinary postings and batch results name their kind", () => {
  const receivable = { ...cash, target: singleEntry.LineTarget.Obligation, item_id: "9007199254740993", amount_accounting: { amount: "-100", currency: "EUR" } };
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
  const line = { target: singleEntry.LineTarget.Category, item: null, category_id: "9007199254740996", amount_accounting: { column_id: "", constant: "123456789.01" }, amount: null, quantity: null, negate: true };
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

test("obligations retain the original date and selected statement line", () => {
  const obligation: SingleEntry.Obligation = { id: "1", revision: "1", kind: singleEntry.ObligationKind.Receivable, document_number: "2025/001", counterparty: "Customer", issued_on: "2025-10-01", due_on: "2025-11-01", description: "", currency: "EUR", outstanding: { amount: "100", currency: "EUR" }, outstanding_accounting: { amount: "100", currency: "EUR" }, source: null, class_id: "2", line_id: "15" };
  assert.deepEqual(singleEntry.parseObligation(obligation), obligation);
  assert.deepEqual(singleEntry.parseObligation({ ...obligation, line_id: "" }).line_id, "", "an empty line follows the class");
  assert.throws(() => singleEntry.parseObligation({ ...obligation, line_id: 15 }));
  assert.throws(() => singleEntry.parseObligation({ ...obligation, outstanding: 100 }));
  assert.throws(() => singleEntry.parseObligation({ ...obligation, issued_on: "01-10-2025" }));
});

test("changing a table operation clears incompatible mappings and never selects real items", () => {
  const workflow = loadSource("modules/accounting/lib/singleEntryWorkflows.ts") as typeof import("./singleEntryWorkflows");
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
  const workflow = loadSource("modules/accounting/lib/singleEntryWorkflows.ts") as typeof import("./singleEntryWorkflows");
  const { LineTarget, WorkflowField: F, WorkflowOperation: O } = singleEntry;
  assert.equal(workflow.newWorkflowLine(O.Post, LineTarget.Category).item, null);
  assert.equal(workflow.newWorkflowLine(O.SaveObligation, LineTarget.Obligation).item, null);
  assert.deepEqual(workflow.newWorkflowLine(O.Post, LineTarget.Obligation).item, { column_id: "", constant: "" });
  assert.equal(workflow.newWorkflowLine(O.Post, LineTarget.CashAccount).category_id, "");
  assert.equal(workflow.newWorkflow("1", O.Post).lines[1].category_id, "", "the user chooses the profile's category");
  const currency = (draft: ReturnType<typeof workflow.newWorkflow>) => draft.fields.find(value => value.field === F.Currency)?.value?.constant;
  assert.equal(currency(workflow.newWorkflow("1", O.SaveObligation, "CZK")), "CZK", "a saved obligation defaults to the accounting currency");
  assert.equal(currency(workflow.newWorkflow("1", O.SaveObligation)), "");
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
  assert.equal(workflow.workflowChoices(F.StatementLine), null, "a statement line is chosen from the profile's form");
  assert.ok(workflow.workflowFields[O.SaveObligation].includes(F.StatementLine));
});

test("standard categories and classes feed standard lines the server accepts for them", () => {
  const drafts = loadSource("modules/accounting/lib/singleEntryDrafts.ts") as typeof import("./singleEntryDrafts");
  const section = (key: number) => drafts.standardLines.find(line => line.key === key)?.section;
  assert.equal(drafts.standardCategories.length, 11);
  assert.equal(new Set(drafts.standardCategories.map(value => value.label)).size, 11);
  for (const value of drafts.standardCategories) {
    assert.ok(value.line === 0 || drafts.categorySections[value.kind].includes(section(value.line) as SingleEntry.LineSection), value.label);
  }
  assert.deepEqual(drafts.standardCategories.filter(value => value.line === 0).map(value => value.kind), [singleEntry.CategoryKind.Income, singleEntry.CategoryKind.Expense]);
  for (const value of drafts.standardClasses) assert.ok(drafts.classSections[value.book].includes(section(value.line) as SingleEntry.LineSection), value.label);
  for (const key of [drafts.standardTransitLine, drafts.standardCashLine, drafts.standardBankLine]) assert.equal(section(key), singleEntry.LineSection.Asset);
  assert.equal(section(drafts.standardOverdraftLine), singleEntry.LineSection.Liability);
});

test("the standard form is complete, ordered and translated", () => {
  const drafts = loadSource("modules/accounting/lib/singleEntryDrafts.ts") as typeof import("./singleEntryDrafts");
  const { Statement, LineSection } = singleEntry;
  const lines = drafts.standardLines;
  assert.equal(new Set(lines.map(line => line.key)).size, lines.length);
  assert.equal(lines.filter(line => line.statement === Statement.IncomeAndExpenses).length, 12);
  assert.equal(lines.filter(line => line.statement === Statement.AssetsAndLiabilities).length, 21);
  for (const line of lines) {
    const own = line.section === LineSection.Income || line.section === LineSection.Expense ? Statement.IncomeAndExpenses : Statement.AssetsAndLiabilities;
    assert.ok(line.section === 0 ? line.parts.length > 0 : line.parts.length === 0 && line.statement === own, String(line.key));
    for (const part of line.parts) assert.equal(lines.find(value => value.key === part.key)?.statement, line.statement, `${line.key} adds ${part.key}`);
  }
  for (const locale of ["en", "sk", "cs", "hu"]) {
    const messages = readFileSync(new URL(`../../../i18n/locales/${locale}/main.ftl`, import.meta.url), "utf8");
    for (const line of lines) assert.match(messages, new RegExp(`^${drafts.standardLineLabel(line.key)} = .+$`, "m"), `${locale} ${line.key}`);
  }
});

test("adding the standard form keeps existing lines and creates parts before their totals", async () => {
  const drafts = loadSource("modules/accounting/lib/singleEntryDrafts.ts") as typeof import("./singleEntryDrafts");
  const { Statement, LineSection } = singleEntry;
  const label = (key: number) => `Line ${key}`;
  const existing: SingleEntry.FormLine[] = [
    { id: "100", revision: "1", statement: Statement.IncomeAndExpenses, form_row: 1, label: "Line 1", section: LineSection.Income, parts: [], archived: false },
    { id: "101", revision: "1", statement: Statement.AssetsAndLiabilities, form_row: 7, label: "Own line", section: LineSection.Asset, parts: [], archived: false },
    { id: "102", revision: "2", statement: Statement.IncomeAndExpenses, form_row: 40, label: "Line 2", section: LineSection.Income, parts: [], archived: true },
  ];
  const saved: SingleEntry.FormLine[] = [];
  const ids = await drafts.addStandardLines(existing, label, async line => {
    for (const part of line.parts) assert.ok(existing.some(value => value.id === part.line_id) || saved.some(value => value.id === part.line_id), `${line.label} adds a saved line`);
    const value = { ...line, id: String(200 + saved.length), revision: "1" };
    saved.push(value);
    return value;
  });
  assert.equal(saved.length, drafts.standardLines.length - 1, "the current standard line is kept; an archived one is replaced");
  assert.equal(ids.get(1), "100");
  assert.equal(ids.size, drafts.standardLines.length);
  const row = (key: number) => saved.find(value => value.label === label(key))!.form_row;
  assert.equal(row(2), 1 + 2, "rows follow the current lines of the statement");
  assert.equal(row(12), 1 + 12);
  assert.equal(row(13), 7 + 1);
  assert.equal(row(26), 7 + 21);
  const total = saved.find(value => value.label === label(12))!;
  assert.deepEqual(total.parts, [{ line_id: ids.get(4), subtract: false }, { line_id: ids.get(11), subtract: true }]);
  assert.equal(drafts.standardLineId([...existing, ...saved], 21, label), ids.get(21));
  const again = await drafts.addStandardLines([...existing, ...saved], label, async () => { throw new Error("nothing is missing"); });
  assert.deepEqual(again, ids);
});
