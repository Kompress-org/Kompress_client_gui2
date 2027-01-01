import assert from "node:assert/strict";
import test from "node:test";
import { AssetKind, DataType, NumberFormat, PanelKind, type Asset } from "./contracts.ts";
import { newColumn, newDataset, newParameter } from "./designer.ts";
import { newReport, querySnapshots } from "./authoring.ts";
import { inferColumns, queryKey, restylePreview, tableQuery } from "./queryColumns.ts";

test("table selection quotes the complete public name as one identifier", () => {
  assert.equal(tableQuery('Sales "2026"; --'), 'SELECT * FROM "Sales ""2026""; --"');
  assert.equal(tableQuery("profile.table"), 'SELECT * FROM "profile.table"');
});

test("result schemas infer report types even when the query returned no rows", () => {
  const types = ["Utf8", "LargeUtf8", "Utf8View", "Int64", "UInt32", "Decimal128(28, 2)", "Decimal256(38, 9)", "Date32", "Date64", 'Timestamp(Microsecond, Some("UTC"))', "Boolean"];
  const columns = inferColumns(types.map((data_type, index) => ({ name: `column_${index}`, data_type, currency: null })), []);
  assert.deepEqual(columns.map((column) => column.data_type), [DataType.Text, DataType.Text, DataType.Text, DataType.Integer, DataType.Integer, DataType.Decimal, DataType.Decimal, DataType.Date, DataType.Date, DataType.Timestamp, DataType.Boolean]);
  assert.equal(columns[5].number_format, NumberFormat.Number);
});

test("refresh preserves custom labels and exact currency formatting without mutating the draft", () => {
  const original = { ...newColumn("total"), label: "Net sales", data_type: DataType.Decimal, number_format: NumberFormat.Currency, currency: "EUR", fraction_digits: 2 };
  const [column] = inferColumns([{ name: "total", data_type: "Int64", currency: null }], [original]);
  assert.deepEqual(column, original);
  assert.notEqual(column, original);
  column.label = "Updated";
  assert.equal(original.label, "Net sales");
});

test("changed schemas remove stale columns and invalid currency references", () => {
  const amount = { ...newColumn("amount"), data_type: DataType.Decimal, number_format: NumberFormat.Currency, currency_field: "currency" };
  const columns = inferColumns([{ name: "amount", data_type: "Decimal128(28, 2)", currency: null }], [amount, newColumn("currency")]);
  assert.equal(columns.length, 1);
  assert.equal(columns[0].currency_field, "");
  assert.equal(columns[0].number_format, NumberFormat.Number);
  assert.equal(amount.currency_field, "currency");
  const [changed] = inferColumns([{ name: "amount", data_type: "Utf8", currency: null }], [amount]);
  assert.equal(changed.data_type, DataType.Text);
  assert.equal(changed.number_format, NumberFormat.Number);
});

test("unsupported types and duplicate aliases cannot silently create an invalid report", () => {
  assert.throws(() => inferColumns([{ name: "amount", data_type: "Float64", currency: null }], []), /amount.*Cast it in SQL/);
  assert.throws(() => inferColumns([{ name: "items", data_type: "List(Int64)", currency: null }], []), /items.*Cast it in SQL/);
  assert.throws(() => inferColumns([{ name: "id", data_type: "Int64", currency: null }, { name: "id", data_type: "Int64", currency: null }], []), /unique alias/);
});

test("preview data becomes stale on query changes but survives presentation changes", () => {
  const definition = newDataset("Sales");
  assert.ok("Dataset" in definition.content);
  const dataset = definition.content.Dataset;
  const key = queryKey(dataset);
  assert.equal(queryKey({ ...dataset, title: "Renamed", columns: [{ ...dataset.columns[0], label: "Total" }] }), key);
  assert.notEqual(queryKey({ ...dataset, sql: "SELECT 1" }), key);
  assert.notEqual(queryKey({ ...dataset, max_rows: 50 }), key);
  assert.notEqual(queryKey({ ...dataset, parameters: [newParameter("customer")] }), key);
});

test("a validated preview can restyle charts without reusing results for changed queries or controls", () => {
  const definition = newReport("Sales");
  assert.ok("Dashboard" in definition.content);
  const asset: Asset = { definition, datasets: querySnapshots(definition.content.Dashboard.queries), profile_name: "test", version: "0",
    summary: { id: "report", title: "Sales", description: "", kind: AssetKind.Dashboard, draft_revision: "3", published_version: "0", retired: false, updated_at: "", can_edit: true } };
  const changed = structuredClone(definition);
  assert.ok("Dashboard" in changed.content);
  changed.content.Dashboard.panels[0].kind = PanelKind.Bar;
  changed.content.Dashboard.panels[0].y_fields = ["value"];
  changed.content.Dashboard.queries[0].definition.columns[0].label = "Revenue";
  const preview = restylePreview(asset, changed);
  assert.ok(preview);
  assert.equal(preview.summary.draft_revision, "3");
  assert.equal(preview.datasets[0].definition.columns[0].label, "Revenue");
  assert.equal(definition.content.Dashboard.panels[0].kind, PanelKind.Table);
  changed.content.Dashboard.queries[0].definition.sql = "SELECT 2 AS value";
  assert.equal(restylePreview(asset, changed), null);
  changed.content.Dashboard.queries = structuredClone(definition.content.Dashboard.queries);
  changed.content.Dashboard.filters.push({ parameter: newParameter("customer"), primary: true, targets: [] });
  assert.equal(restylePreview(asset, changed), null);
});
