import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { completeDefinition, definitionText, newReport, parseDefinition, parsePanels, querySnapshots, queryUsed, renameQuery, temporaryAsset } from "./authoring.ts";
import { DataType, DefaultKind, FilterControl, PanelKind, PeriodBoundary } from "./contracts.ts";

function report() {
  const definition = newReport("Monthly sales");
  if (!("Dashboard" in definition.content)) throw new Error("Expected dashboard");
  return definition.content.Dashboard;
}

test("a new report owns its query and can round-trip without records or external dataset IDs", () => {
  const definition = newReport("Sales");
  assert.deepEqual(parseDefinition(definitionText(definition)), definition);
  const d = report();
  assert.equal(d.panels[0].dataset_id, d.queries[0].key);
  assert.equal(querySnapshots(d.queries)[0].definition.sql, d.queries[0].definition.sql);
});

test("a compact chart definition accepts symbolic enum names and supplies appearance defaults", () => {
  const [chart] = parsePanels([{ id: "sales", title: "Sales", dataset_id: "monthly", kind: "Bar", x_field: "month", y_fields: ["revenue"] }]);
  assert.equal(chart.kind, PanelKind.Bar);
  assert.equal(chart.width, 6);
  assert.equal(chart.height, 360);
  assert.equal(chart.show_legend, true);
  assert.deepEqual(chart.actions, []);
  const charts = parsePanels([{ kind: "Table" }, { kind: "Kpi" }]);
  assert.notEqual(charts[0].id, charts[1].id);
  assert.deepEqual(parsePanels(JSON.parse(definitionText([chart]))), [chart]);
});

test("full definition import preserves SQL, exact numbers, period controls", () => {
  const d = report();
  const amount = "9007199254740993.123456789";
  d.queries[0].definition.sql = 'SELECT CAST($amount AS DECIMAL(28, 9)) AS amount -- keep this SQL\n';
  d.queries[0].definition.parameters = [{ key: "amount", label: "Amount", data_type: DataType.Decimal, control: FilterControl.Number, required: false,
    multiple: false, default_kind: DefaultKind.Literal, default_values: [{ value: { Decimal: amount } }], choices: [], lookup: null }];
  d.period = { date_basis: "Posting date", selection: { DateRange: { start_filter: "from", end_filter: "to", end_boundary: PeriodBoundary.Exclusive } } };
  const definition = { schema_version: 1 as const, content: { Dashboard: d } };
  const encoded = definitionText(definition);
  assert.match(encoded, /"Exclusive"/);
  assert.deepEqual(parseDefinition(encoded), definition);
});

test("invalid fields and enums fail with a location instead of silently losing settings", () => {
  assert.throws(() => parsePanels([{ kind: "Bars" }]), /charts\[0\].kind/);
  assert.throws(() => parsePanels([{ kind: 999 }]), /charts\[0\].kind/);
  assert.throws(() => parsePanels([{ kind: "Bar", category: "month" }]), /charts\[0\].category: unknown field/);
  assert.throws(() => parsePanels([{ y_fields: "amount" }]), /charts\[0\].y_fields/);
  assert.throws(() => parsePanels([{ stacked: "false" }]), /charts\[0\].stacked/);
  assert.throws(() => parseDefinition('{"schema_version":2,"content":{"Dashboard":{}}}'), /schema_version/);
  assert.throws(() => parseDefinition('{"schema_version":1,"content":{"Dashboard":{},"Dataset":{}}}'), /content/);
  assert.throws(() => parseDefinition('{"schema_version":1,"content":{"Dashboard":{"grants":[{"subject":{"Role":"a"},"capabilities":["Manage"]}]}}}'), /report.grants: unknown field/);
});

test("unfinished but well-typed report configuration remains editable", () => {
  const definition = parseDefinition('{"schema_version":1,"content":{"Dashboard":{"title":"Work in progress","queries":[{"key":"sales","definition":{"sql":"SELECT"}}]}}}');
  assert.ok("Dashboard" in definition.content);
  assert.equal(definition.content.Dashboard.queries[0].definition.sql, "SELECT");
  assert.deepEqual(definition.content.Dashboard.panels, []);
  assert.deepEqual(parseDefinition(definitionText(definition)), definition);
});

test("renaming a query updates panels, lookup choices and filter targets without changing SQL", () => {
  const d = report();
  d.filters = [{ primary: true, parameter: { key: "customer", label: "Customer", data_type: DataType.Text, control: FilterControl.Select, required: false,
    multiple: false, default_kind: DefaultKind.Literal, default_values: [], choices: [], lookup: { dataset_id: "query_1", value_field: "id", label_field: "name" } },
    targets: [{ dataset_id: "query_1", parameter_key: "customer" }] }];
  const renamed = renameQuery(d, "query_1", "sales");
  assert.equal(renamed.panels[0].dataset_id, "sales");
  assert.equal(renamed.filters[0].parameter.lookup?.dataset_id, "sales");
  assert.equal(renamed.filters[0].targets[0].dataset_id, "sales");
  assert.equal(renamed.queries[0].definition.sql, d.queries[0].definition.sql);
  assert.equal(d.queries[0].key, "query_1");
  assert.equal(queryUsed(renamed, "sales"), true);
  assert.equal(queryUsed(renamed, "unused"), false);
  assert.throws(() => renameQuery(d, "query_1", "bad key"));
  d.queries.push({ ...structuredClone(d.queries[0]), key: "taken" });
  assert.throws(() => renameQuery(d, "query_1", "taken"));
});

test("complete export captures pinned query definitions without changing the original", () => {
  const d = report();
  const snapshots = querySnapshots(d.queries);
  snapshots[0].version = "7";
  d.queries = [];
  d.dataset_versions = [{ dataset_id: "query_1", version: "7" }];
  const definition = { schema_version: 1 as const, content: { Dashboard: d } };
  const complete = completeDefinition(definition, snapshots);
  assert.ok("Dashboard" in complete.content);
  assert.equal(complete.content.Dashboard.queries[0].definition.sql, snapshots[0].definition.sql);
  assert.deepEqual(complete.content.Dashboard.dataset_versions, []);
  assert.equal(d.queries.length, 0);
  assert.equal(d.dataset_versions[0].version, "7");
  assert.throws(() => completeDefinition(definition, []), /query_1/);
});

test("definition import limits UTF-8 bytes, not just character count", () => {
  const source = JSON.stringify({ schema_version: 1, content: { Dashboard: { description: "€".repeat(400_000) } } });
  assert.ok(source.length < 1024 * 1024);
  assert.throws(() => parseDefinition(source), /1 MiB/);
});

test("an unfinished draft with a missing query can be reopened, while complete export identifies the missing query", () => {
  const d = report();
  d.queries = [];
  const definition = { schema_version: 1 as const, content: { Dashboard: d } };
  assert.deepEqual(completeDefinition(definition, [], false), definition);
  assert.throws(() => completeDefinition(definition, []), /query_1/);
});

test("the documented example is importable and connects its charts and period to its owned query", () => {
  const example = parseDefinition(readFileSync(new URL("../../../docs/report-example.json", import.meta.url), "utf8"));
  assert.ok("Dashboard" in example.content);
  const d = example.content.Dashboard;
  assert.equal(d.queries[0].key, d.panels[0].dataset_id);
  assert.equal(d.filters.length, 2);
  assert.equal(d.filters[0].targets[0].dataset_id, d.queries[0].key);
  assert.deepEqual(parseDefinition(definitionText(example)), example);
});

test("protobuf integer settings reject fractional and out-of-range values before saving", () => {
  assert.throws(() => parsePanels([{ width: 1.5 }]), /charts\[0\].width/);
  assert.throws(() => parsePanels([{ height: -1 }]), /charts\[0\].height/);
  assert.throws(() => parsePanels([{ height: 4294967296 }]), /charts\[0\].height/);
});


test("temporary reports are detached from the source and have no stored identity", () => {
  const definition = newReport("Sales");
  const temporary = temporaryAsset("profile", definition);
  assert.equal(temporary.summary.id, "");
  assert.equal(temporary.summary.draft_revision, "0");
  assert.equal(temporary.version, "0");
  assert.equal(temporary.summary.can_edit, true);
  if (!("Dashboard" in temporary.definition.content) || !("Dashboard" in definition.content)) throw new Error("Expected dashboard");
  temporary.definition.content.Dashboard.title = "Experiment";
  assert.equal(definition.content.Dashboard.title, "Sales");
  assert.deepEqual(parseDefinition(definitionText(temporary.definition)), temporary.definition);
});

test("a definition file keeps its numeric dataset versions and loses no digit of a longer one", () => {
  const file = (version: unknown) => JSON.stringify({ schema_version: 1, content: { Dashboard: { dataset_versions: [{ dataset_id: "sales", version }] } } });
  const read = (version: unknown) => {
    const { content } = parseDefinition(file(version));
    return "Dashboard" in content ? content.Dashboard.dataset_versions[0].version : null;
  };
  assert.equal(read(7), "7");
  assert.equal(read(undefined), "0");
  assert.equal(read("9007199254740993"), "9007199254740993");
  for (const invalid of [-1, 1.5, 9007199254740992, "1.5", "-1", "", null]) assert.throws(() => read(invalid));
  // Files written before still read the same, and so do new ones in an older editor.
  assert.match(definitionText(parseDefinition(file(7))), /"version": 7\b/);
  assert.match(definitionText(parseDefinition(file("9007199254740993"))), /"version": "9007199254740993"/);
});
