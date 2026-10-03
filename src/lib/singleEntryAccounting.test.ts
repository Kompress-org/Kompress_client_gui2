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
