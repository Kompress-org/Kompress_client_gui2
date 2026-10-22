import assert from "node:assert/strict";
import test from "node:test";
import { chartNumber, compareExactDecimals, formatExactDecimal, formatNumericCell, numericText } from "./numbers.ts";
import { DataType, NumberFormat, cellText, type DatasetColumn } from "./contracts.ts";

test("large exact amounts retain cents beyond JavaScript's safe integer range", () => {
  assert.equal(formatExactDecimal("9007199254740993.01", "en-US"), "9,007,199,254,740,993.01");
  assert.equal(formatExactDecimal("99999999999999999999999999.99", "en-US"), "99,999,999,999,999,999,999,999,999.99");
  assert.equal(formatExactDecimal("-0.0000000000000000000000000001", "en-US"), "-0.0000000000000000000000000001");
});

test("display rounding handles carry and negative ties without floating point arithmetic", () => {
  assert.equal(formatExactDecimal("9999999999999999.995", "en-US", { fractionDigits: 2 }), "10,000,000,000,000,000.00");
  assert.equal(formatExactDecimal("-1.005", "en-US", { fractionDigits: 2 }), "-1.01");
  assert.equal(formatExactDecimal("1.0049", "en-US", { fractionDigits: 2 }), "1.00");
  assert.equal(formatExactDecimal("3", "en-US", { fractionDigits: 4 }), "3.0000");
});

test("currencies and percent use locale layout while retaining the original precision", () => {
  assert.equal(formatExactDecimal("1234.50", "en-US", { currency: "EUR" }), "EUR\u00a01,234.50");
  assert.equal(formatExactDecimal("1234.50", "sk-SK", { currency: "EUR" }), "1\u00a0234,50\u00a0EUR");
  assert.equal(formatExactDecimal("1234.50", "cs-CZ", { currency: "CZK" }), "1\u00a0234,50\u00a0CZK");
  assert.equal(formatExactDecimal("0.1234567890123456789012345678", "en-US", { percent: true }), "12.34567890123456789012345678%");
  assert.equal(formatExactDecimal("1", "en-US", { percent: true }), "100%");
});

test("sorting compares exact signed decimals and equivalent scales", () => {
  assert.equal(compareExactDecimals("9007199254740993.01", "9007199254740993.02"), -1);
  assert.equal(compareExactDecimals("1.20", "1.2"), 0);
  assert.equal(compareExactDecimals("-20", "-2"), -1);
  assert.equal(compareExactDecimals("-0.00", "0"), 0);
});

test("null stays distinct from zero and chart coordinates do not replace exact source values", () => {
  assert.equal(chartNumber({ kind: "null" }), null);
  assert.equal(chartNumber({ kind: "integer", value: "0" }), 0);
  const cell = { kind: "text" as const, value: "9007199254740993.01" };
  chartNumber(cell);
  assert.equal(cell.value, "9007199254740993.01");
  for (const value of ["", " ", "1,20", "NaN", "Infinity", "1e3", "--2"]) {
    assert.throws(() => chartNumber({ kind: "text", value }));
  }
});

test("compact labels can expose exact values and currency formatting needs a denomination", () => {
  const column: DatasetColumn = { key: "amount", label: "Amount", data_type: DataType.Decimal,
    number_format: NumberFormat.Compact, currency: "", currency_field: "", fraction_digits: null };
  const cell = { kind: "text" as const, value: "9007199254740993.01" };
  assert.equal(formatNumericCell(cell, column, "en-US", undefined, true), "9,007,199,254,740,993.01");
  assert.equal(formatNumericCell({ kind: "text", value: "1.005" }, { ...column, fraction_digits: 2 }, "en-US", undefined, true), "1.005");
  assert.throws(() => formatNumericCell(cell, { ...column, number_format: NumberFormat.Currency }, "en-US"));
  assert.equal(formatNumericCell({ kind: "null" }, column, "en-US"), "—");
});

test("money retains its exact amount and own currency in every numeric display mode", () => {
  const cell = { kind: "money" as const, value: { amount: "9007199254740993.0150", currency: "EUR" } };
  const column: DatasetColumn = { key: "amount", label: "Amount", data_type: DataType.Decimal,
    number_format: NumberFormat.Currency, currency: "USD", currency_field: "", fraction_digits: 2 };
  assert.equal(cellText(cell), "9007199254740993.0150 EUR");
  assert.equal(numericText(cell), "9007199254740993.0150");
  assert.equal(chartNumber({ kind: "money", value: { amount: "10.50", currency: "EUR" } }), 10.5);
  for (const number_format of [NumberFormat.Currency, NumberFormat.Compact, NumberFormat.Percent, NumberFormat.Number]) {
    assert.equal(formatNumericCell(cell, { ...column, number_format }, "en-US", "CZK"), "9007199254740993.0150 EUR");
    assert.equal(formatNumericCell(cell, { ...column, number_format }, "sk-SK", undefined, true), "9007199254740993.0150 EUR");
  }
});
