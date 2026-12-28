import assert from "node:assert/strict";
import test from "node:test";
import { actionFilters, cellScalar, defaultValues, inputScalar, loadDatasets, lookupChoices, resultCsv, resultsForRequest } from "./runtime.ts";
import { DataType, DefaultKind, FilterControl, type DashboardDefinition, type Parameter, type QueryResult } from "./contracts.ts";

const parameter = (change: Partial<Parameter> = {}): Parameter => ({ key: "customer", label: "Customer", data_type: DataType.Integer,
  control: FilterControl.Select, required: true, multiple: false, default_values: [], default_kind: DefaultKind.Literal, choices: [], lookup: null, ...change });
const result = (): QueryResult => ({ columns: [{ name: "id", data_type: "Int64", currency: null }, { name: "label", data_type: "Utf8", currency: null }],
  rows: [[{ kind: "integer", value: "9007199254740993" }, { kind: "text", value: "Customer" }]], row_count: 1, elapsed_ms: 1, truncated: false });

test("filter input retains exact integers and decimals and rejects invalid dates", () => {
  assert.deepEqual(inputScalar(DataType.Integer, "9007199254740993"), { value: { Integer: "9007199254740993" } });
  assert.deepEqual(inputScalar(DataType.Decimal, "9999999999999.123456789"), { value: { Decimal: "9999999999999.123456789" } });
  for (const value of ["-0", "01", "1.5", "9223372036854775808"]) assert.throws(() => inputScalar(DataType.Integer, value));
  assert.throws(() => inputScalar(DataType.Date, "2026-02-29"));
  assert.deepEqual(inputScalar(DataType.Date, "2024-02-29"), { value: { Date: "2024-02-29" } });
  assert.throws(() => inputScalar(DataType.Timestamp, "2026-09-16T12:00:00"));
});

test("relative defaults follow the user's timezone across midnight", () => {
  const date = parameter({ data_type: DataType.Date, control: FilterControl.Date, default_kind: DefaultKind.Today });
  const now = new Date("2026-01-01T00:30:00Z");
  assert.deepEqual(defaultValues(date, "America/New_York", now), [{ value: { Date: "2025-12-31" } }]);
  assert.deepEqual(defaultValues({ ...date, default_kind: DefaultKind.MonthStart }, "America/New_York", now), [{ value: { Date: "2025-12-01" } }]);
  assert.deepEqual(defaultValues({ ...date, default_kind: DefaultKind.YearStart }, "Europe/Bratislava", now), [{ value: { Date: "2026-01-01" } }]);
});

test("lookup choices keep exact identities and never accept a truncated choice set", () => {
  const input = parameter({ lookup: { dataset_id: "customers", value_field: "id", label_field: "label" } });
  const response = result();
  assert.deepEqual(lookupChoices(input, response), [{ value: { value: { Integer: "9007199254740993" } }, label: "Customer" }]);
  response.rows.push(response.rows[0]);
  assert.equal(lookupChoices(input, response).length, 1);
  response.truncated = true;
  assert.throws(() => lookupChoices(input, response), /incomplete/);
});

test("drill actions map by field name and preserve exact IDs", () => {
  const response = result();
  const dashboard: DashboardDefinition = { title: "", description: "", filters: [{ parameter: parameter(), targets: [], primary: false }], panels: [], refresh_seconds: 0, dataset_versions: [], queries: [], period: null };
  assert.deepEqual(actionFilters([{ column_key: "id", filter_key: "customer" }], response.rows[0], response.columns, dashboard),
    [{ key: "customer", values: [{ value: { Integer: "9007199254740993" } }] }]);
  assert.throws(() => actionFilters([{ column_key: "missing", filter_key: "customer" }], response.rows[0], response.columns, dashboard));
});

test("dashboard refresh keeps matching results visible only while waiting for replacement", () => {
  const data = result();
  const ready = { key: "sales", refresh: 1, results: { orders: { status: "ready" as const, result: data, completedAt: 1 } } };
  const pending = resultsForRequest(ready, "sales", 2);
  assert.deepEqual(pending.orders, { status: "loading", previous: data });
  assert.deepEqual(resultsForRequest({ ...ready, refresh: 2, results: pending }, "sales", 3), pending);
  assert.deepEqual(resultsForRequest(ready, "another filter", 2), {});
  const failed = { orders: { status: "error" as const, error: "failed" } };
  assert.equal(resultsForRequest({ ...ready, refresh: 2, results: failed }, "sales", 2), failed);
});

test("obsolete requests cannot publish results or start queued datasets", async () => {
  let current = true;
  const pending: (() => void)[] = [];
  const started: string[] = [];
  const published: string[] = [];
  const run = loadDatasets(["one", "two", "three"], async (id) => {
    started.push(id);
    await new Promise<void>((resolve) => pending.push(resolve));
    return result();
  }, (id, state) => published.push(`${id}:${state.status}`), () => current);
  assert.deepEqual(started, ["one", "two"]);
  current = false;
  pending.forEach((resolve) => resolve());
  await run;
  assert.deepEqual(started, ["one", "two"]);
  assert.deepEqual(published, ["one:loading", "two:loading"]);
});

test("CSV preserves exact amounts and neutralizes formula-like text", () => {
  const response: QueryResult = { columns: [{ name: "amount", data_type: "Decimal128(28, 2)", currency: null }, { name: "memo", data_type: "Utf8", currency: null }],
    rows: [[{ kind: "text", value: "-9007199254740993.01" }, { kind: "text", value: '=HYPERLINK("bad")' }]], row_count: 1, elapsed_ms: 0, truncated: false };
  assert.equal(resultCsv(response, ["amount", "memo"]), '"amount","memo"\r\n"-9007199254740993.01","\'=HYPERLINK(""bad"")"');
  assert.throws(() => resultCsv(response, ["missing"]));
});


test("money cannot lose its denomination through a report filter and exports as given", () => {
  const cell = { kind: "money" as const, value: { amount: "10.50", currency: "EUR" } };
  assert.throws(() => cellScalar(cell, DataType.Decimal), /exact report filter/);
  assert.throws(() => cellScalar(cell, DataType.Text), /exact report filter/);
  const response: QueryResult = { columns: [{ name: "amount", data_type: "Decimal128(20, 2)", currency: "EUR" }],
    rows: [[cell]], row_count: 1, elapsed_ms: 0, truncated: false };
  assert.equal(resultCsv(response, ["amount"]), '"amount"\r\n"10.50 EUR"');
});
