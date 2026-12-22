import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { DataMenuPreference } from "./recordViewPreference.ts";
import type { FieldDefinition, FormStateShape } from "./state.ts";

const {
  accountingPeriodForField, conversionGroupForField, linkedRowSnapshot, normalizeConversionEvidence,
} = loadSource("records/lib/linkedRowInfo") as typeof import("./linkedRowInfo.ts");
const { createEmptyFormState, setFieldValue } = loadSource("records/lib/state") as typeof import("./state.ts");
const { applyHydratedLinkResponse } = loadSource("records/lib/linkVersions") as typeof import("./linkVersions.ts");
const { configureDateOrder, formatFieldValue, getDateOrder } = loadSource("shared/temporal/temporal") as typeof import("../../shared/temporal/temporal.ts");
const { dataMenuLayout, dataMenuItems } = loadSource("records/lib/dataMenu") as typeof import("./dataMenu.ts");
const {
  dataMenuKey, readDataMenus, writeDataMenus,
} = loadSource("records/lib/recordViewPreference") as typeof import("./recordViewPreference.ts");

const CompanionRole = { Converted: 9, Conversion: 10, RateMode: 11, RateDate: 12, Rate: 13 } as const;

const field = (dataKey: string, overrides: Partial<FieldDefinition> = {}): FieldDefinition => ({
  dataKey, originalDisplayName: dataKey, displayName: dataKey, dataType: "text", isLink: false, isComputed: false, ...overrides,
});

const kartaTypes: Record<string, string> = { Datum: "date", Pocet_MJ: "numeric", Nazov: "text" };
const formatter = {
  formatField: (table: string, column: string, value: string) =>
    formatFieldValue(value, table === "Skladova_karta" ? kartaTypes[column] ?? "text" : "text"),
  tableColumns: (table: string) => table === "Skladova_karta" ? ["Nazov", "Datum", "Pocet_MJ"] : [],
};

function withDateOrder(order: "year-month-day" | "day-month-year", run: () => void) {
  const before = getDateOrder();
  configureDateOrder(order);
  try { run(); } finally { configureDateOrder(before); }
}

function tovarForm(): FormStateShape {
  return createEmptyFormState("sklad", "Tovar", [
    field("Nazov"),
    field("C.Karty", { isLink: true, linkMode: 0, linkTargetTable: "Skladova_karta", linkDisplayColumns: ["Nazov"] }),
  ]);
}

const datePin = { linkColumn: "C.Karty", column: "Datum" };
const stockPin = { linkColumn: "C.Karty", column: "Pocet_MJ" };
const helper = {
  data_menu: [
    { kind: "linked_column", link_column: "C.Karty", source_column: "Datum", label: "Dátum karty" },
    { kind: "linked_column", link_column: "C.Karty", source_column: "Pocet_MJ", label: "Na sklade" },
    { kind: "linked_column", link_column: "C.Karty", source_column: "Datum", label: "Duplicate" },
  ],
};

function views(form: FormStateShape) {
  return form.fields.map((def, i) => ({ def, displayValue: form.values[i], value: form.values[i], linkDisplay: form.linkDisplayMap[i] }));
}

test("DataMenu follows the selected card without retaining its old values, and respects date order", () => {
  const form = tovarForm();
  const menu = dataMenuLayout(helper, undefined, () => {});
  const items = () => dataMenuItems(form, views(form), formatter, menu, true);
  const values = () => items().pins.map((item) => item.value);
  assert.deepEqual(values(), ["", ""]);
  assert.deepEqual(items().pins.map((item) => item.label), ["Dátum karty", "Na sklade"]);
  assert.deepEqual(items().sources.map((group) => group.title), ["Skladova_karta", "Tovar"]);

  setFieldValue(form, 1, "12", true);
  assert.deepEqual(values(), ["…", "…"]);
  applyHydratedLinkResponse(form, 1, "12", {
    data: { id: "12", Nazov: "Karta 12", Datum: "2026-09-18", Pocet_MJ: "5", deleted: "false", row_revision: "3" },
    row_display_values: ["Karta 12"],
  });
  assert.deepEqual(items().sources[0].fields.map((item) => item.label), ["Nazov"]);
  withDateOrder("year-month-day", () => assert.deepEqual(values(), ["2026-09-18", "5"]));
  withDateOrder("day-month-year", () => assert.deepEqual(values(), ["18-09-2026", "5"]));
  setFieldValue(form, 1, "13", true);
  assert.equal(form.hydratedLinkData?.["C.Karty"], undefined);
  assert.deepEqual(values(), ["…", "…"]);
  applyHydratedLinkResponse(form, 1, "13", { data: { Nazov: "Karta 13", Pocet_MJ: "7" } });
  assert.deepEqual(values(), ["", "7"]);
  form.resolvedLinks = { "C.Karty": { id: "13", status: "RESTRICTED" } };
  assert.deepEqual(values(), ["", ""]);
  assert.equal(items().pins[1].status, "restricted");
  assert.deepEqual(items().sources.map((group) => group.title), ["Tovar"]);
});

test("linkedRowSnapshot handles copied diffs, lookup normalization, and unavailable statuses", () => {
  const form = tovarForm();
  form.fields[1] = { ...form.fields[1], linkMode: 1 };
  form.values[1] = "12";
  form.resolvedLinks = {
    "C.Karty": {
      id: "12", status: 1,
      saved: { version: "4", data: { id: "12", Nazov: "Karta", Pocet_MJ: "5", Datum: "2026-09-18" }, row_display_values: ["Karta"] },
      newer: { version: "6", data: { Nazov: "Karta B", Pocet_MJ: "7", Datum: "2026-09-18" }, row_display_values: ["Karta B"], changed_fields: ["Pocet_MJ"] },
    },
  };
  withDateOrder("day-month-year", () => {
    const snap = linkedRowSnapshot(form, form.fields[1], formatter);
    assert.equal(snap?.status, "superseded");
    assert.deepEqual(snap?.columns.map((c) => [c.column, c.value, !!c.changed]), [
      ["Nazov", "Karta", false], ["Datum", "18-09-2026", false], ["Pocet_MJ", "5 → 7", true],
    ]);
  });

  form.resolvedLinks = { "C.Karty": { id: "12", status: "DELETED" } };
  const deleted = linkedRowSnapshot(form, form.fields[1], formatter);
  assert.equal(deleted?.status, "deleted");
  assert.deepEqual(deleted?.columns, []);
});

test("conversion helpers and accounting period matching", () => {
  const fields = [
    field("Amount", { dataType: "money" }),
    field("Amount_converted", { dataType: "money", generatedFrom: "Amount", generatedRole: CompanionRole.Converted }),
    field("Amount_conversion", { dataType: "bigint", generatedFrom: "Amount", generatedRole: CompanionRole.Conversion }),
    field("Note"),
  ];
  assert.deepEqual(conversionGroupForField(fields, 0), { amountKey: "Amount", convertedKey: "Amount_converted", proofKey: "Amount_conversion" });
  assert.deepEqual(conversionGroupForField(fields, 1), { amountKey: "Amount", convertedKey: "Amount_converted", proofKey: "Amount_conversion" });
  assert.equal(conversionGroupForField(fields, 3), null);
  fields[0].conversion = { column: "Amount_converted", rate_column: "Sale", ledger_postings: [] };
  fields.push(field("Sale", { exchangeRate: {
    source_currency_column: "", source_currency: "USD", date_column: "Issued", target_currency: "EUR", owner_rate_column: "",
  } }), field("Stored", { generatedFrom: "Sale", generatedRole: CompanionRole.Rate }));
  assert.equal(conversionGroupForField(fields, 5, ["", "", "7"])?.proofKey, "Amount_conversion");

  const ev = normalizeConversionEvidence({
    evidence_id: 77, original: { amount: "10.50", currency: "USD" }, converted: { amount: "9.66", currency: "EUR" },
    conversion_basis_date: "2026-09-18", rate_date: "2026-09-17", source_id: "ecb", accounting_units: "0.92", foreign_units: "1", foreign_currency: "USD",
  });
  assert.equal(ev?.evidenceId, "77");
  assert.equal(ev?.basisDate, "2026-09-18");
  assert.equal(normalizeConversionEvidence({}), null);

  const period = { id: "5", start: "2026-01-01", end: "2026-12-31", status: "open" as const };
  assert.equal(accountingPeriodForField("journal_books", "accounting_period_id", "5", undefined, period), period);
  assert.equal(accountingPeriodForField("journal_books", "accounting_period_id", "6", undefined, period), null);
  assert.equal(accountingPeriodForField("invoices", "tax_date", "2026-05-01", "tax_date", period), period);
  assert.equal(accountingPeriodForField("invoices", "note", "", "tax_date", period), null);
});

test("personal pins coexist with blueprint defaults, preserve mixed order and reset without changing the blueprint", () => {
  let pref: DataMenuPreference | undefined;
  const layout = () => dataMenuLayout(helper, pref, (next) => { pref = next; });
  const own = { column: "Nazov" };
  const linked = { linkColumn: "C.Karty", column: "Nazov" };
  layout().toggle(own);
  layout().toggle(linked);
  layout().swap(own, stockPin);
  assert.deepEqual(layout().pins, [datePin, own, stockPin, linked]);
  layout().toggle(stockPin);
  assert.deepEqual(layout().pins, [datePin, own, linked]);
  const form = tovarForm();
  setFieldValue(form, 0, "Draft", true);
  assert.equal(dataMenuItems(form, views(form), formatter, layout(), false).pins[1].value, "Draft");
  layout().toggle(stockPin);
  assert.deepEqual(layout().pins, [datePin, own, linked, stockPin]);
  layout().reset();
  assert.deepEqual(layout().pins, [datePin, stockPin]);
  assert.equal(layout().customized, false);
});

test("data menu preferences are scoped, validated, deduplicated and round-trip without business values", () => {
  const key = dataMenuKey("host", "user", "sklad", "Tovar");
  assert.notEqual(key, dataMenuKey("host", "other", "sklad", "Tovar"));
  assert.notEqual(key, dataMenuKey("other", "user", "sklad", "Tovar"));
  assert.notEqual(key, dataMenuKey("host", "user", "sklad/Tovar", "Tovar"));
  const map = new Map<string, string>();
  const storage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); } };
  writeDataMenus({ [key]: { order: [stockPin, stockPin, { column: "" }], hidden: [datePin] } }, storage);
  assert.deepEqual(readDataMenus(storage), { [key]: { order: [stockPin], hidden: [datePin] } });
  assert.deepEqual(readDataMenus({ getItem: () => "{" }), {});
});

test("mixed blueprint fields keep their order and new defaults remain visible alongside customizations", () => {
  const uiHelper = { data_menu: [helper.data_menu[0], { kind: "column", column: "Nazov" }, helper.data_menu[1]] };
  const own = { column: "Nazov" };
  assert.deepEqual(dataMenuLayout(uiHelper, undefined, () => {}).pins, [datePin, own, stockPin]);
  const layout = dataMenuLayout(uiHelper, { order: [stockPin], hidden: [datePin] }, () => {});
  assert.deepEqual(layout.pins, [stockPin, own]);
});

test("Tovar refreshes stock without touching the negotiated JNC or following a projected product link", () => {
  const { liveTargets, liveMenuView, targetKey } = loadSource("records/lib/liveDataMenu") as typeof import("./liveDataMenu.ts");
  const form = createEmptyFormState("sklad", "Tovar", [
    ...tovarForm().fields,
    field("JNC", { linkedValue: { linkColumn: "C.Karty", sourceColumn: "Nakupna_cena", mode: 1, overridable: true } }),
    field("Product", { isLink: true, linkMode: 0, linkTargetTable: "Products",
      linkedValue: { linkColumn: "C.Karty", sourceColumn: "Product", mode: 1 } }),
  ]);
  const id = "9223372036854775807";
  form.values = ["Draft", id, "130", "7"];
  form.baselineValues = ["Saved", id, "150", "7"];
  form.valueOverrides = { JNC: { intent: "omitted", baseline: "manual", expected: "150", actual: "130", savedExpected: "150" } };
  const targets = liveTargets(form, [stockPin], true);
  assert.deepEqual(targets, [{ column: "C.Karty", table: "Skladova_karta", id }]);
  const updates = new Map([[targetKey(targets[0]), { Pocet_MJ: "38", Nakupna_cena: "200" }]]);
  const view = liveMenuView(form, targets, updates);
  assert.equal(view.hydratedLinkData?.["C.Karty"].data.Pocet_MJ, "38");
  assert.equal(view.values[2], "130");
  assert.equal(view.baselineValues[2], "150");
  assert.equal(view.valueOverrides?.JNC.savedExpected, "150");
  form.lookupsSuspended = true;
  assert.equal(liveMenuView(form, targets, updates), form);
});

test("live stock changes update only the menu and never leak into a different card or a frozen record", () => {
  const { liveTargets, liveMenuView, targetKey } = loadSource("records/lib/liveDataMenu") as typeof import("./liveDataMenu.ts");
  const form = tovarForm();
  setFieldValue(form, 0, "Draft", true);
  setFieldValue(form, 1, "12", true);
  applyHydratedLinkResponse(form, 1, "12", { data: { Pocet_MJ: "48" } });
  const targets = liveTargets(form, [stockPin, datePin], false);
  assert.equal(targets.length, 1);
  const updates = new Map([[targetKey(targets[0]), { Pocet_MJ: "38" }]]);
  const snapshot = (view: FormStateShape) => linkedRowSnapshot(view, form.fields[1], formatter);
  const stock = (view: FormStateShape) => snapshot(view)?.columns.find(col => col.column === "Pocet_MJ")?.value;
  const original = JSON.stringify(form);
  assert.equal(stock(liveMenuView(form, targets, updates)), "38");
  assert.equal(stock(form), "48");
  assert.equal(JSON.stringify(form), original);
  assert.equal(snapshot(liveMenuView(form, targets, new Map([[targetKey(targets[0]), null]])))?.status, "unavailable");
  setFieldValue(form, 1, "13", true);
  assert.equal(stock(liveMenuView(form, liveTargets(form, [stockPin], false), updates)), undefined);
  form.lookupsSuspended = true;
  assert.deepEqual(liveTargets(form, [stockPin], false), []);
  form.lookupsSuspended = false;
  form.fields[1].linkMode = 1;
  assert.deepEqual(liveTargets(form, [stockPin], false), []);
});
