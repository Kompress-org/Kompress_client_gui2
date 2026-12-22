import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { FieldDefinition } from "./state.ts";

const { createFieldPresenter } = loadSource("records/lib/fieldPresentation") as typeof import("./fieldPresentation.ts");
const { configureDateOrder, getDateOrder } = loadSource("shared/temporal/temporal") as typeof import("../../shared/temporal/temporal.ts");
const { rustCheckCountry, storeRustCheck } = loadSource("records/lib/semantics") as typeof import("./semantics.ts");
const options = { fieldValidations: [], timezone: "Europe/Bratislava", phoneCountry: "SK", currencyCodes: ["EUR"] };
const clean = { modified: false, filterLocked: false, isComputedScript: false };

function field(dataKey: string, dataType = "text"): FieldDefinition {
  return { dataKey, dataType, displayName: dataKey, originalDisplayName: dataKey, isLink: false, isComputed: false };
}

test("a single edit on a 100-field row reuses all 99 unaffected presentations", () => {
  const present = createFieldPresenter(options);
  const fields = Array.from({ length: 100 }, (_, i) => field(String(i), "email"));
  const before = fields.map((def, i) => present(def, i, "a@example.org", undefined, clean));
  const after = fields.map((def, i) => present(def, i, i === 42 ? "a@" : "a@example.org", undefined, clean));
  assert.equal(after.filter((view, i) => view === before[i]).length, 99);
  assert.equal(after[42].diagnosticLevel, "error");
  assert.deepEqual(after[42].facts, []);
  assert.equal(before[42].diagnosticLevel, "");
  assert.equal(before[42].facts[0][1], "example.org");
  assert.deepEqual(present(fields[42], 42, "a@example.org", undefined, clean), before[42]);
});

test("unchanged text still reflects every lock, script, override and link change", () => {
  const present = createFieldPresenter(options);
  const def = { ...field("customer"), isLink: true };
  for (const key of ["modified", "filterLocked", "isComputedScript"] as const) {
    const before = present(def, 0, "7", undefined, clean);
    const changed = present(def, 0, "7", undefined, { ...clean, [key]: true });
    assert.equal(before[key], false);
    assert.equal(changed[key], true);
    assert.equal(present(def, 0, "7", undefined, clean)[key], false);
  }
  for (const label of ["Alice", "Bob", "", undefined]) {
    assert.equal(present(def, 0, "7", label, clean).linkDisplay, label);
  }
});

test("field identity and position select the right metadata and validation", () => {
  const present = createFieldPresenter({ ...options, fieldValidations: [
    { data_key: "note", required: true, locked: false, limits: { min: 0, max: 4, warn_at: 3, count_mode: 1 } }, null,
  ] });
  const note = field("note");
  assert.equal(present(note, 0, "abc", undefined, clean).diagnosticLevel, "warning");
  assert.equal(present(note, 0, "abcde", undefined, clean).diagnosticLevel, "error");
  assert.equal(present(note, 1, "abcde", undefined, clean).diagnosticLevel, "");
  const currency = { ...field("note"), currencyChoice: true };
  assert.deepEqual(present(currency, 1, "abcde", undefined, clean).choices, ["", "EUR"]);
});

test("a new display context refreshes dates, link parts and accounting warnings without changing raw values", () => {
  const before = getDateOrder();
  const def = { ...field("posting", "date"), linkDisplayTypes: ["text", "date"] };
  const accountingPeriod = {
    id: "1", profile_name: "books", period_start: "2026-01-01", period_end: "2026-12-31", status: 1,
    previous_period_id: "", closed_at: "", closed_by_user_id: "", period_type: 2,
  };
  const raw = "2025-11-30";
  try {
    configureDateOrder("day-month-year");
    const present = createFieldPresenter({ ...options, accountingDateColumn: "posting", accountingPeriod });
    const outside = present(def, 0, raw, "A · " + raw, clean);
    assert.equal(outside.value, raw);
    assert.equal(outside.displayValue, "30-11-2025");
    assert.equal(outside.linkDisplay, "A · 30-11-2025");
    assert.equal(outside.diagnosticLevel, "error");
    assert.match(outside.diagnostic, /01-01-2026/);
    configureDateOrder("year-month-day");
    const refreshed = createFieldPresenter(options)(def, 0, raw, "A · " + raw, clean);
    assert.equal(refreshed.displayValue, raw);
    assert.equal(refreshed.linkDisplay, "A · " + raw);
    assert.equal(refreshed.diagnostic, "");
  } finally {
    configureDateOrder(before);
  }
});

test("refreshed Rust validation and pricing metadata apply to unchanged values", () => {
  const iban = field("account", "iban");
  const table = { ...field("table"), catalogReference: "table" as const };
  rustCheckCountry("SK");
  const present = createFieldPresenter(options);
  assert.equal(present(iban, 0, "SK00", undefined, clean).diagnostic, "");
  const loading = present(table, 1, "42", undefined, clean);
  storeRustCheck("iban", "SK00", "Invalid account", "SK");
  const refreshed = createFieldPresenter({ ...options, pricingTables: [
    { id: "42", profile_name: "books", table_name: "entries", global: false, columns: [] },
  ] });
  assert.equal(refreshed(iban, 0, "SK00", undefined, clean).diagnostic, "Invalid account");
  assert.notEqual(loading.displayValue, "books.entries");
  assert.equal(refreshed(table, 1, "42", undefined, clean).displayValue, "books.entries");
});

test("desktop and phone show the date warning and the accepted header publication", async () => {
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { RecordFormFields } = loadSource("records/components/RecordFormFields") as typeof import("../components/RecordFormFields");
  const { TooltipProvider } = loadSource("shared/ui/tooltip") as typeof import("../../shared/ui/tooltip");
  const { formatTemporal } = loadSource("shared/temporal/temporal") as typeof import("../../shared/temporal/temporal");
  const present = createFieldPresenter({ ...options, appliedDates: { Sale: "2026-11-06" } });
  const date = field("Entered", "date");
  const rate = { ...field("Sale", "exchange_rate"), exchangeRate: {
    source_currency_column: "", source_currency: "USD", date_column: "Issued", target_currency: "EUR", owner_rate_column: "",
  } };
  const views = [present(date, 0, "2026-11-08", undefined, clean, true), present(rate, 1, "114", undefined, clean)];
  assert.equal(views[0].diagnosticLevel, "warning");
  assert.equal(present(date, 0, "2026-11-08", undefined, clean, false).diagnostic, "");
  assert.ok(views[1].appliedRate?.includes(formatTemporal("2026-11-06")));
  for (const isPhone of [false, true]) {
    const props = {
      isPhone, fieldViews: views, visitedFields: new Set(), staleLinkColumns: new Set(), fieldValidations: [],
      form: { fields: [date, rate], values: views.map(view => view.value), fieldStates: {} },
      selection: null, active: -1, viewingSavedVersion: true, canResetOverride: () => false,
    } as unknown as import("../components/RecordFormFields").RecordFormFieldsProps;
    const html = renderToStaticMarkup(createElement(TooltipProvider, null, createElement(RecordFormFields, props)));
    assert.ok(html.includes(isPhone ? views[0].diagnostic : "text-warning-text"));
    assert.ok(html.includes(views[1].displayValue));
  }
});
