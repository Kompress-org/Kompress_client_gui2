import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { parseDefinition, definitionText } from "../../src/reporting/lib/authoring.ts";
import { buildReportChart } from "../../src/reporting/lib/charts.ts";
import { DataType, PanelKind, type QueryResult } from "../../src/reporting/lib/contracts.ts";

const files = readdirSync(new URL(".", import.meta.url)).filter((name) => name.endsWith(".json"));
for (const file of files) {
  test(`${file}: imports, binds all filters, and renders chart mappings`, () => {
    const definition = parseDefinition(readFileSync(new URL(file, import.meta.url), "utf8"));
    assert.deepEqual(parseDefinition(definitionText(definition)), definition);
    assert.ok("Dashboard" in definition.content);
    const dashboard = definition.content.Dashboard;
    const queries = new Map(dashboard.queries.map((query) => [query.key, query.definition]));
    assert.equal(queries.size, dashboard.queries.length);
    assert.equal(new Set(dashboard.panels.map((panel) => panel.id)).size, dashboard.panels.length);
    for (const filter of dashboard.filters) {
      for (const target of filter.targets) {
        const parameter = queries.get(target.dataset_id)?.parameters.find((p) => p.key === target.parameter_key);
        assert.equal(parameter?.data_type, filter.parameter.data_type);
        assert.deepEqual(parameter?.default_values, filter.parameter.default_values);
      }
    }
    for (const [key, dataset] of queries) {
      assert.ok(!/multi_rust_dev|rok_2017\./.test(dataset.sql), "SQL must use the selected profile's aliases");
      const used = [...dataset.sql.matchAll(/\$([a-z_]+)/g)].map((match) => match[1]);
      assert.deepEqual([...new Set(used)].sort(), dataset.parameters.map((p) => p.key).sort());
      for (const parameter of dataset.parameters) {
        assert.ok(dashboard.filters.some((f) => f.targets.some((t) => t.dataset_id === key && t.parameter_key === parameter.key)));
      }
    }
    for (const panel of dashboard.panels) {
      const dataset = queries.get(panel.dataset_id);
      assert.ok(dataset, panel.id);
      const fields = new Set(dataset.columns.map((column) => column.key));
      for (const field of [panel.x_field, panel.series_field, panel.size_field, ...panel.y_fields, ...panel.table_fields].filter(Boolean)) {
        assert.ok(fields.has(field), `${panel.id}: ${field}`);
      }
      assert.ok(panel.description.length > 20);
      assert.ok(panel.width >= 1 && panel.width <= 12);
      const result: QueryResult = {
        columns: dataset.columns.map((column) => ({ name: column.key, data_type: column.data_type === DataType.Decimal ? "Decimal128(28, 2)" : column.data_type === DataType.Integer ? "Int64" : column.data_type === DataType.Date ? "Date32" : "Utf8" })),
        rows: [0, 1].map((index) => dataset.columns.map((column) => ({ kind: "text" as const, value: column.data_type === DataType.Date ? `2017-0${index + 1}-01` : column.data_type === DataType.Text ? `Category ${index}` : `${index + 1}` }))),
        row_count: 2, elapsed_ms: 0, truncated: false,
      };
      if (panel.kind === PanelKind.Kpi) { result.rows = result.rows.slice(0, 1); result.row_count = 1; }
      assert.doesNotThrow(() => buildReportChart(panel, dataset, result, "en-US"));
      assert.doesNotThrow(() => buildReportChart(panel, dataset, { ...result, rows: [], row_count: 0 }, "en-US"));
    }
  });
}

test("stock reports use the table-defined stock value rather than rebuilding its formula", () => {
  for (const name of ["03-stock-capital.json", "04-stock-activity.json"]) {
    const definition = parseDefinition(readFileSync(new URL(name, import.meta.url), "utf8"));
    assert.ok("Dashboard" in definition.content);
    for (const query of definition.content.Dashboard.queries) {
      if (!query.definition.sql.includes("WITH stock AS")) continue;
      assert.match(query.definition.sql, /CAST\(k\."Hodnota" AS DECIMAL\(28,2\)\)/);
      assert.doesNotMatch(query.definition.sql, /"Pocet MJ"\s*\*\s*k\."Nakupna_cena"/);
    }
  }
});
