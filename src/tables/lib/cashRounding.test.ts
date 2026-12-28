import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { CASH_ROUNDING_ACCOUNTS, CASH_ROUNDING_RULES, dueOptions, loadCashRounding, paidColumns,
  parseRoundingRecord, roundingData, roundingId, roundingIncrement, roundingSelection, roundingTables, saveCashRounding,
  type CashRoundingApi, type CashRoundingDraft } from "./cashRounding.ts";

function metadata() {
  const column = (name: string, field_type: string, currency = "") => ({ name, field_type, currency, quantity_ledger: false });
  const behavior = (column_id: number, generated_from = "", read_only = false) => ({ column_id, generated_from, read_only });
  const tables = [
    { id: 10, name: "Payments", profile_name: "demo", global: false,
      columns: [column("Paid €", "MONEY", "EUR"), column("Due €", "MONEY", "EUR"),
        column("Payment", "ACCOUNTING_PAYMENT_METHOD"), column("Invoice", "LINK(Invoices)"),
        column("Other invoice", "LINK(Invoices)"), column("Booked debit", "MONEY", "EUR"),
        column("USD total", "MONEY", "USD"), column("Projected", "MONEY", "EUR")],
      column_behaviors: { "Paid €": behavior(101), "Due €": behavior(102), Payment: behavior(103),
        Invoice: behavior(104), "Other invoice": behavior(105), "Booked debit": behavior(106, "accounting"),
        "USD total": behavior(107), Projected: behavior(108, "Invoice.Total", true) } },
    { id: 20, name: "Invoices", profile_name: "demo", global: false,
      columns: [column("Total", "MONEY", "EUR")], column_behaviors: { Total: behavior(201) } },
    { id: 30, name: "Global", profile_name: "global", global: true, columns: [], column_behaviors: {} },
  ];
  const catalog = { tables: tables.map((table) => ({ ...table, depends_on: table.id === 10
    ? [{ column_name: "Invoice", table_name: "Invoices" }, { column_name: "Other invoice", table_name: "Invoices" }]
    : [] })) };
  return { details: { tables }, catalog };
}
const draft: CashRoundingDraft = { paidColumnId: "101", dueKey: "104:201", methodColumnId: "103", increment: "0.05" };
const revision = "9223372036854775807";
function record(enabled = "true") {
  return { row_version: "7", data: { id: "50", row_revision: revision, table_id: "10", amount_paid_column_id: "101", amount_due_column_id: "201",
    amount_due_link_column_id: "104", payment_method_column_id: "103", increment: "0.0500", enabled } };
}
function fakeApi(row: ReturnType<typeof record> | null = null) {
  const { details, catalog } = metadata();
  const writes: unknown[][] = [];
  const api: CashRoundingApi = {
    getProfileDetails: async () => details,
    getTableCatalog: async () => catalog,
    searchTableByColumn: async (...args) => {
      assert.deepEqual(args, ["demo", CASH_ROUNDING_RULES, "table_id", "10", 2]);
      return { hits: row ? [{ id: "50" }] : [], total_count: row ? 1 : 0 };
    },
    getRecord: async (...args) => { assert.deepEqual(args, ["demo", CASH_ROUNDING_RULES, "50"]); return row; },
    getLastRecord: async (...args) => { assert.deepEqual(args, ["demo", CASH_ROUNDING_ACCOUNTS, "id"]); return { row: { data: { id: "1" } } }; },
    createRecord: async (...args) => { writes.push(["create", ...args]); return { success: true, inserted_id: "50" }; },
    updateRecord: async (...args) => { writes.push(["update", ...args]); return { success: true }; },
    deleteRecord: async (...args) => { writes.push(["delete", ...args]); return { success: true }; },
  };
  return { api, writes };
}

test("metadata uses stable IDs and accounting semantics, with distinct paths for repeated invoice links", () => {
  const { details, catalog } = metadata();
  const tables = roundingTables(details, catalog, "demo");
  assert.equal(tables.length, 2);
  assert.equal(tables[0].accounting, true);
  assert.equal(tables[1].accounting, false);
  assert.deepEqual(paidColumns(tables[0]).map((column) => column.id), ["101", "102", "106"]);
  assert.deepEqual(dueOptions(tables[0], tables).filter((option) => option.linkColumnId), [
    { key: "104:201", columnId: "201", linkColumnId: "104", label: "Invoice → Total" },
    { key: "105:201", columnId: "201", linkColumnId: "105", label: "Other invoice → Total" },
  ]);
  details.tables[0].column_behaviors["Paid €"]!.column_id = 0;
  assert.throws(() => roundingTables(details, catalog, "demo"), /invalid-response/);
});

test("identifiers reject unsafe numbers and preserve full-width string IDs", () => {
  assert.equal(roundingId("9223372036854775807"), "9223372036854775807");
  for (const id of [0, -1, 1.5, 9007199254740992, "01", "9223372036854775808", null, undefined]) {
    assert.throws(() => roundingId(id), /invalid-response/);
  }
});

test("increments accept exact cents without floating-point rounding", () => {
  for (const value of ["0.05", ".05", " 0.0500 "]) assert.equal(roundingIncrement(value), "0.05");
  assert.equal(roundingIncrement("1.0000"), "1.00");
  assert.equal(roundingIncrement("0.1"), "0.10");
  for (const value of ["", "0", "0.005", "0.0501", "1.01", "2", "-0.05", "5e-2", "NaN"]) {
    assert.throws(() => roundingIncrement(value), /invalid-increment/);
  }
});

test("loading restores enabled or disabled rules with their exact edit revision", async () => {
  for (const enabled of ["true", "false"]) {
    const { api } = fakeApi(record(enabled));
    const setup = await loadCashRounding(api, "demo", "Payments");
    assert.deepEqual(setup.record, { id: "50", revision, enabled: enabled === "true", draft });
    assert.equal(setup.accountsReady, true);
  }
  assert.throws(() => parseRoundingRecord(record(), "51", "10"), /invalid-response/);
  assert.throws(() => parseRoundingRecord(record(), "50", "20"), /invalid-response/);
});

test("missing or invalid edit revisions are rejected even with a valid history version", () => {
  const row = record();
  for (const row_revision of [undefined, null, 0, "0", "-1", "1.5", "bad", Number.MAX_SAFE_INTEGER + 1, "9223372036854775808"]) {
    assert.throws(() => parseRoundingRecord({ ...row, data: { ...row.data, row_revision } }, "50", "10"), /cash-rounding-invalid-response/);
  }
});

test("cash rounding protects saved bindings and changed drafts while untouched defaults can be cleared", async () => {
  const { api, writes } = fakeApi(record());
  const setup = await loadCashRounding(api, "demo", "Payments");
  assert.deepEqual(roundingSelection(setup, draft, null), {
    next: null, removesSaved: true, replacesSaved: false, discardsEdits: false,
  });
  const moved = roundingSelection(setup, { ...draft, increment: "0.10" }, "102");
  assert.equal(moved.replacesSaved, true);
  assert.equal(moved.discardsEdits, true);
  const empty = { ...setup, record: null };
  const initial = roundingSelection(empty, null, "101");
  assert.deepEqual(roundingSelection(empty, initial.next, null), {
    next: null, removesSaved: false, replacesSaved: false, discardsEdits: false,
  });
  assert.ok(roundingSelection(empty, draft, null).discardsEdits);
  assert.deepEqual(writes, []);
});

test("create saves selected column IDs and an internal enabled flag", async () => {
  const { api, writes } = fakeApi();
  const setup = await loadCashRounding(api, "demo", "Payments");
  assert.equal(setup.record, null);
  await saveCashRounding(api, "demo", setup, draft);
  assert.deepEqual(writes, [["create", "demo", CASH_ROUNDING_RULES, {
    table_id: "10", amount_paid_column_id: "101", amount_due_column_id: "201", amount_due_link_column_id: "104",
    payment_method_column_id: "103", increment: "0.05", enabled: true,
  }]]);
});

test("update clears an old invoice link when a local due column is selected and sends the revision", async () => {
  const { api, writes } = fakeApi(record());
  const setup = await loadCashRounding(api, "demo", "Payments");
  await saveCashRounding(api, "demo", setup, { ...draft, dueKey: "local:102" });
  assert.deepEqual(writes, [["update", "demo", CASH_ROUNDING_RULES, "50", {
    table_id: "10", amount_paid_column_id: "101", amount_due_column_id: "102", amount_due_link_column_id: null,
    payment_method_column_id: "103", increment: "0.05", enabled: true,
  }, revision]]);
});

test("disable deletes the binding with its revision; no existing rule means no write", async () => {
  const { api, writes } = fakeApi(record());
  await saveCashRounding(api, "demo", await loadCashRounding(api, "demo", "Payments"), null);
  assert.deepEqual(writes, [["delete", "demo", CASH_ROUNDING_RULES, "50", revision]]);
  const empty = fakeApi();
  await saveCashRounding(empty.api, "demo", await loadCashRounding(empty.api, "demo", "Payments"), null);
  assert.deepEqual(empty.writes, []);
});

test("invalid selections and missing accountant settings do not write", async () => {
  const { api, writes } = fakeApi();
  const setup = await loadCashRounding(api, "demo", "Payments");
  for (const patch of [{ dueKey: "local:101" }, { paidColumnId: "107" }, { paidColumnId: "108" },
    { methodColumnId: "104" }, { dueKey: "999:201" }]) {
    await assert.rejects(saveCashRounding(api, "demo", setup, { ...draft, ...patch }), /select-columns/);
  }
  assert.throws(() => roundingData({ ...setup, accountsReady: false }, draft), /accounts-required/);
  assert.throws(() => roundingData({ ...setup, table: { ...setup.table, accounting: false } }, draft), /select-columns/);
  assert.deepEqual(writes, []);
  api.getLastRecord = async () => ({ row: null });
  assert.equal((await loadCashRounding(api, "demo", "Payments")).accountsReady, false);
});

test("duplicates, refused saves and revision conflicts are surfaced without retrying writes", async () => {
  const { api } = fakeApi(record());
  const setup = await loadCashRounding(api, "demo", "Payments");
  let attempts = 0;
  api.updateRecord = async () => { attempts++; throw new Error("Revision conflict"); };
  await assert.rejects(saveCashRounding(api, "demo", setup, draft), /Revision conflict/);
  assert.equal(attempts, 1);
  api.updateRecord = async () => ({ success: false });
  await assert.rejects(saveCashRounding(api, "demo", setup, draft), /save-refused/);
  api.searchTableByColumn = async () => ({ hits: [{ id: "50" }, { id: "51" }], total_count: 2 });
  await assert.rejects(loadCashRounding(api, "demo", "Payments"), /invalid-response/);
});

test("every cash-rounding message is available in all supported locales", () => {
  const source = ["../components/CashRoundingSettings.tsx", "cashRounding.ts"].map((path) =>
    readFileSync(new URL(path, import.meta.url), "utf8")).join("\n");
  const required = new Set([...source.matchAll(/"(cash-rounding-[a-z-]+)"/g)].map((match) => match[1]));
  required.add("cash-rounding-payment-method-type");
  for (const locale of ["en", "sk", "cs", "hu"]) {
    const text = readFileSync(new URL(`../../i18n/locales/${locale}/main.ftl`, import.meta.url), "utf8");
    const keys = [...text.matchAll(/^(cash-rounding-[a-z-]+) = .+$/gm)].map((match) => match[1]);
    assert.equal(new Set(keys).size, keys.length, `${locale}: duplicate keys`);
    assert.deepEqual(new Set(keys), required, `${locale}: missing or unused messages`);
  }
});
