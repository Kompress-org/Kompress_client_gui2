import assert from "node:assert/strict";
import test from "node:test";
import { CompanionRole, needsRateReview, waitingForRate } from "./rateFields.ts";
import { waitingAmounts, waitingRecords, WaitingReason, type WaitingConversion } from "./waiting.ts";

test("the pending list keeps amounts together per record and requires both read and update", () => {
  const sale: WaitingConversion = {
    table_name: "Sales", record_id: "9223372036854775807", amount_column_name: "Net", amount: { amount: "12.00", currency: "USD" },
    source_currency: "USD", rate_column: "Sale", target_currency: "EUR", date: "2026-12-11", reason: WaitingReason.Publication,
  };
  const rows = [sale, { ...sale, table_name: "Other" }, { ...sale, amount_column_name: "Tax", reason: WaitingReason.Ready }];
  const read = { object: "data:Books/*", action: "read" };
  const update = { object: "data:Books/Sales", action: "update" };
  assert.deepEqual(waitingRecords("Books", rows, [read]), []);
  assert.deepEqual(waitingRecords("Books", rows, [update]), []);
  const records = waitingRecords("Books", rows, [read, update]);
  assert.equal(records.length, 1);
  assert.deepEqual(records[0].target, { profile: "Books", table: "Sales", id: sale.record_id });
  assert.deepEqual(records[0].amounts, [sale, rows[2]]);
});

test("a save counts the waiting amounts of every record once with its latest number", () => {
  const invoice = { table_name: "Invoices", id: "9223372036854775807", waiting_amounts: 2 };
  const line = { table_name: "Lines", id: invoice.id, waiting_amounts: 1 };
  assert.equal(waitingAmounts([]), 0);
  assert.equal(waitingAmounts([undefined, {}, { affected_records: [{ ...line, waiting_amounts: 0 }] }]), 0);
  assert.equal(waitingAmounts([{ affected_records: [invoice, line] }]), 3);
  assert.equal(waitingAmounts([{ affected_records: [invoice, line] }, { affected_records: [{ ...invoice, waiting_amounts: 1 }] }]), 2);
});

test("target currency money stays complete without an exchange rate or proof", () => {
  const selection = { dataKey: "Sale", exchangeRate: {
    source_currency: "", source_currency_column: "Currency", date_column: "Day", target_currency: "EUR", owner_rate_column: "",
  } };
  const amount = { dataKey: "Net", conversion: { column: "Net EUR", rate_column: "Sale", ledger_postings: [] } };
  const fields = [selection, amount,
    { generatedFrom: "Net", generatedRole: CompanionRole.Converted, dataKey: "Net EUR" },
    { generatedFrom: "Net", generatedRole: CompanionRole.Conversion, dataKey: "Proof" }];
  const saved: Record<string, string> = { Sale: "", Net: "25.00", "Net EUR": "25.00", Currency: "EUR", Proof: "" };
  for (const field of [selection, amount]) assert.equal(waitingForRate(fields, field, key => saved[key]), false);
  assert.equal(needsRateReview(fields, saved, { Note: "Keep me" }), false);
  assert.equal(needsRateReview(fields, saved, { Net: "26.00" }), true);
});

test("saving a waiting foreign amount requests review even when the user has not edited it", () => {
  const amount = {
    dataKey: "Net", conversionCurrency: { kind: "column", name: "Currency" } as const,
    conversion: { column: "Net", rate_column: "Sale", ledger_postings: [] },
  };
  const selection = { dataKey: "Sale", exchangeRate: {
    source_currency: "", source_currency_column: "Currency", date_column: "Day", target_currency: "EUR", owner_rate_column: "",
  } };
  const fields = [selection, amount, { generatedFrom: "Net", generatedRole: CompanionRole.Conversion, dataKey: "Proof" }];
  const saved = { Sale: "5", Net: "12.00", Currency: "USD", Proof: "" };
  assert.equal(needsRateReview(fields, saved, {}), true);
  assert.equal(needsRateReview(fields, { ...saved, Proof: "3" }, {}), false);
  assert.equal(needsRateReview(fields, { ...saved, Currency: "EUR" }, {}), false);
  assert.equal(needsRateReview(fields, { ...saved, Net: "" }, {}), false);
  assert.equal(waitingForRate(fields, amount, (key) => key === "Net" ? "12.00" : key === "Currency" ? "USD" : ""), true);
});
