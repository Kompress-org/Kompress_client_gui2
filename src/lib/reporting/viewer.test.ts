import assert from "node:assert/strict";
import test from "node:test";
import { CalendarUnit, calendarRange, inheritedPeriod, periodKeys, rangeBindings, rangeUnit, readRange, reportSelections, resolvedFilters, restoreView, sameFilters, selectionValid, shiftRange, type ViewerSelection } from "./viewer.ts";
import { DataType, DefaultKind, ExecutionPurpose, FilterControl, PeriodBoundary, type DashboardDefinition, type DateRange, type Parameter, type ParameterBinding } from "./contracts.ts";
import { newPanel } from "./designer.ts";

const parameter = (key: string, changes: Partial<Parameter> = {}): Parameter => ({ key, label: key, data_type: DataType.Date, control: FilterControl.Date,
  required: true, multiple: false, default_values: [], default_kind: DefaultKind.Literal, choices: [], lookup: null, ...changes });
const config = (end_boundary: PeriodBoundary = PeriodBoundary.Inclusive): DateRange => ({ start_filter: "from", end_filter: "to", end_boundary });
function dashboard(): DashboardDefinition {
  return { title: "Sales", description: "", filters: [parameter("from"), parameter("to")].map((parameter) => ({ parameter, targets: [], primary: false })),
    panels: [{ ...newPanel("sales", "Sales"), id: "sales" }], grants: [], refresh_seconds: 0, dataset_versions: [], queries: [], period: { date_basis: "Invoice date", selection: { DateRange: config() } } };
}
const august = { start: "2026-08-01", end: "2026-08-31" };

test("calendar periods handle leap years and never overflow when moving from a long month", () => {
  assert.deepEqual(calendarRange("2024-02-15", CalendarUnit.Month), { start: "2024-02-01", end: "2024-02-29" });
  assert.deepEqual(calendarRange("2100-02-15", CalendarUnit.Month), { start: "2100-02-01", end: "2100-02-28" });
  assert.deepEqual(shiftRange({ start: "2024-03-01", end: "2024-03-31" }, CalendarUnit.Month, -1), { start: "2024-02-01", end: "2024-02-29" });
  assert.deepEqual(shiftRange({ start: "2026-10-01", end: "2026-12-31" }, CalendarUnit.Quarter, 1), { start: "2027-01-01", end: "2027-03-31" });
  assert.deepEqual(calendarRange("2024-12-31", CalendarUnit.Year), { start: "2024-01-01", end: "2024-12-31" });
  assert.equal(rangeUnit(august), CalendarUnit.Month);
  assert.equal(rangeUnit({ start: "2026-08-01", end: "2026-08-16" }), CalendarUnit.Custom);
});

test("custom period navigation retains inclusive day counts across daylight-saving boundaries", () => {
  const first = { start: "2026-03-27", end: "2026-03-30" };
  assert.deepEqual(shiftRange(first, CalendarUnit.Custom, 1), { start: "2026-03-31", end: "2026-04-03" });
  assert.deepEqual(shiftRange(shiftRange(first, CalendarUnit.Custom, 1), CalendarUnit.Custom, -1), first);
});

test("the displayed inclusive end date maps to the actual query boundary", () => {
  const inclusive = rangeBindings(config(), august);
  const exclusive = rangeBindings(config(PeriodBoundary.Exclusive), august);
  assert.deepEqual(inclusive[1].values, [{ value: { Date: "2026-08-31" } }]);
  assert.deepEqual(exclusive[1].values, [{ value: { Date: "2026-09-01" } }]);
  assert.deepEqual(readRange(config(), inclusive), august);
  assert.deepEqual(readRange(config(PeriodBoundary.Exclusive), exclusive), august);
  assert.equal(readRange(config(), [{ key: "from", values: [{ value: { Date: "2026-09-02" } }] }, ...inclusive.slice(1)]), null);
  assert.throws(() => rangeBindings(config(), { start: "2026-09-02", end: "2026-09-01" }));
});

test("period transfer uses explicit typed configuration, converts boundaries and ignores unrelated filter names", () => {
  const source = dashboard(), target = dashboard();
  target.period = { date_basis: "Posting date", selection: { DateRange: { start_filter: "begin", end_filter: "until", end_boundary: PeriodBoundary.Exclusive } } };
  const transferred = inheritedPeriod(source, target, rangeBindings(config(), august));
  assert.deepEqual(transferred.map((binding) => binding.key), ["begin", "until"]);
  assert.deepEqual(transferred[1].values, [{ value: { Date: "2026-09-01" } }]);
  assert.deepEqual(periodKeys(target.period), ["begin", "until"]);
  target.period = { date_basis: "Accounting period", selection: { AccountingPeriodFilter: "period" } };
  assert.deepEqual(inheritedPeriod(source, target, rangeBindings(config(), august)), []);
  target.period = null;
  assert.deepEqual(inheritedPeriod(source, target, rangeBindings(config(), august)), []);
});

test("query selections resolve defaults once and explicit saved dates stay fixed", () => {
  const report = dashboard();
  report.filters[0].parameter.default_values = [{ value: { Date: "2026-01-01" } }];
  report.filters[1].parameter.default_values = [{ value: { Date: "2026-12-31" } }];
  assert.deepEqual(resolvedFilters(report, [], "Europe/Bratislava")[0].values, [{ value: { Date: "2026-01-01" } }]);
  const saved = rangeBindings(config(), august);
  assert.deepEqual(resolvedFilters(report, saved, "America/New_York"), saved);
  assert.equal(sameFilters(saved, [...saved].reverse()), true);
  assert.equal(sameFilters(saved, resolvedFilters(report, [], "UTC")), false);
});

test("republishing preserves compatible filters and panel preferences without requiring a matching publication number", () => {
  const report = dashboard();
  const view = { filters: rangeBindings(config(), august), panels: [{ panel_id: "sales", width: 12, height: 360, hidden: false }] };
  const restored = restoreView(report, view, "UTC");
  assert.deepEqual(restored.filters, view.filters);
  assert.deepEqual(restored.panels, view.panels);
  assert.equal(restored.changed, false);
  assert.equal(selectionValid(report, restored.filters), true);
});

test("removed filters, changed parameter types and deleted panels require review instead of silently widening a saved selection", () => {
  const report = dashboard();
  report.filters[0].parameter.data_type = DataType.Integer;
  const view = { filters: [...rangeBindings(config(), august), { key: "removed", values: [{ value: { Text: "ACME" } }] } as ParameterBinding],
    panels: [{ panel_id: "removed", width: 12, height: 360, hidden: true }] };
  const restored = restoreView(report, view, "UTC");
  assert.equal(restored.changed, true);
  assert.deepEqual(restored.panels, []);
  assert.deepEqual(restored.filters.find((binding) => binding.key === "from")?.values, []);
  assert.equal(selectionValid(report, restored.filters), false);
});

test("a report cannot run before its required period is complete", () => {
  const report = dashboard();
  assert.equal(selectionValid(report, []), false);
  assert.equal(selectionValid(report, rangeBindings(config(), august).slice(0, 1)), false);
  report.period = { date_basis: "Accounting period", selection: { AccountingPeriodFilter: "period" } };
  report.filters = [{ parameter: parameter("period", { data_type: DataType.Integer, control: FilterControl.Number }), targets: [], primary: false }];
  assert.equal(selectionValid(report, [{ key: "period", values: [{ value: { Integer: "0" } }] }]), false);
  assert.equal(selectionValid(report, [{ key: "period", values: [{ value: { Integer: "9007199254740993" } }] }]), true);
  report.period = null;
  report.filters[0].parameter.multiple = true;
  assert.equal(selectionValid(report, [{ key: "period", values: [{ value: { Integer: "1" } }, { value: { NullValue: 0 } }] }]), false);
});

test("return navigation retains drafts and applied filters separately and isolates user/profile/server contexts", () => {
  const first = reportSelections("server-a:user-a:profile-a");
  const selection: ViewerSelection = { filters: rangeBindings(config(), august), draft: rangeBindings(config(), { start: "2026-09-01", end: "2026-09-30" }), panels: [], selectedView: "", viewTitle: "", purpose: ExecutionPurpose.View, action: { panel_id: "", action_index: 0 }, version: 1 };
  first.set("sales", selection);
  first.set("sales@original-visit", selection);
  first.open("sales", [], 1);
  assert.deepEqual(first.get("sales@original-visit"), selection);
  first.set("sales", selection);
  first.open("details", [], 2);
  assert.deepEqual(first.get("sales"), selection);
  const second = reportSelections("server-a:user-b:profile-a");
  assert.equal(second.get("sales"), undefined);
  first.set("sales", selection);
  assert.equal(second.get("sales"), undefined);
  assert.equal(first.get("sales"), undefined);
});
