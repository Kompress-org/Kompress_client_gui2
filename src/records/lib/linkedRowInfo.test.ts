import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { FieldDefinition, FormStateShape } from "./state.ts";

const {
  accountingPeriodForField, conversionGroupForField, linkedRowSnapshot, mergePinnedLinkFields, normalizeConversionEvidence, parseTableUiHelper, pinnedLinkGroups,
} = loadSource("records/lib/linkedRowInfo") as typeof import("./linkedRowInfo.ts");
const { createEmptyFormState, setFieldValue } = loadSource("records/lib/state") as typeof import("./state.ts");
const { applyHydratedLinkResponse } = loadSource("records/lib/linkVersions") as typeof import("./linkVersions.ts");
const { configureDateOrder, formatFieldValue, getDateOrder } = loadSource("shared/temporal/temporal") as typeof import("../../shared/temporal/temporal.ts");
const {
  parsePinnedLinkFields, pinnedTableKey, readPinnedLinkFields, writePinnedLinkFields,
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

test("pinned linked-record columns update live and respect date order", () => {
  const form = tovarForm();
  const pins = [
    { linkColumn: "C.Karty", sourceColumn: "Datum" },
    { linkColumn: "C.Karty", sourceColumn: "Pocet_MJ" },
    { linkColumn: "Missing", sourceColumn: "Datum" },
  ];

  const empty = pinnedLinkGroups(form, pins, formatter);
  assert.equal(empty.length, 1);
  assert.deepEqual(empty[0].entries.map((e) => [e.sourceColumn, e.value, !!e.loading]), [["Datum", "", false], ["Pocet_MJ", "", false]]);

  setFieldValue(form, 1, "12", true);
  assert.deepEqual(pinnedLinkGroups(form, pins, formatter)[0].entries.map((e) => [e.value, e.loading]), [["…", true], ["…", true]]);

  applyHydratedLinkResponse(form, 1, "12", {
    data: { id: "12", Nazov: "Karta 12", Datum: "2026-09-18", Pocet_MJ: "5", deleted: "false", row_revision: "3" },
    row_display_values: ["Karta 12"],
  });
  withDateOrder("year-month-day", () => {
    const [group] = pinnedLinkGroups(form, pins, formatter);
    assert.equal(group.linkDisplay, "Karta 12");
    assert.deepEqual(group.entries.map((e) => [e.sourceColumn, e.value]), [["Datum", "2026-09-18"], ["Pocet_MJ", "5"]]);
  });
  withDateOrder("day-month-year", () => {
    const [group] = pinnedLinkGroups(form, pins, formatter, { "C.Karty": "18-09-2026 · Karta 12" });
    assert.equal(group.linkDisplay, "18-09-2026 · Karta 12");
    assert.deepEqual(group.entries.map((e) => e.value), ["18-09-2026", "5"]);
  });

  setFieldValue(form, 1, "13", true);
  assert.equal(form.hydratedLinkData?.["C.Karty"], undefined);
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

test("pinned link field preferences parse, deduplicate and round-trip", () => {
  assert.equal(pinnedTableKey("sklad", "Tovar"), "sklad/Tovar");
  const parsed = parsePinnedLinkFields(JSON.stringify({
    "sklad/Tovar": [{ linkColumn: "C.Karty", sourceColumn: "Datum" }, { linkColumn: "C.Karty", sourceColumn: "Datum" }, { linkColumn: "", sourceColumn: "X" }],
  }));
  assert.deepEqual(parsed, { "sklad/Tovar": [{ linkColumn: "C.Karty", sourceColumn: "Datum" }] });
  const map = new Map<string, string>();
  const storage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); } };
  writePinnedLinkFields(parsed, storage);
  assert.deepEqual(readPinnedLinkFields(storage), parsed);
});

test("table ui_helper parses defaults and merges with user pins without duplicates", () => {
  const helper = parseTableUiHelper({
    data_menu: [
      { kind: "linked_column", link_column: "C.Karty", source_column: "Datum", label: "Dátum karty" },
      { kind: "linked_column", link_column: "C.Karty", source_column: "Pocet_MJ", label: "Na sklade" },
      { kind: "linked_column", link_column: "C.Karty", source_column: "Datum", label: "Duplicate" },
      { kind: "column", column: "NC", label: "Celkom" },
    ],
  });
  assert.deepEqual(helper.linkedFields, [
    { linkColumn: "C.Karty", sourceColumn: "Datum", label: "Dátum karty" },
    { linkColumn: "C.Karty", sourceColumn: "Pocet_MJ", label: "Na sklade" },
  ]);
  assert.deepEqual(helper.ownColumns, [{ column: "NC", label: "Celkom" }]);

  const merged = mergePinnedLinkFields(helper.linkedFields, [
    { linkColumn: "C.Karty", sourceColumn: "Datum" },
    { linkColumn: "C.Karty", sourceColumn: "Nazov" },
  ]);
  assert.deepEqual(merged, [
    { linkColumn: "C.Karty", sourceColumn: "Datum", label: "Dátum karty", locked: true },
    { linkColumn: "C.Karty", sourceColumn: "Pocet_MJ", label: "Na sklade", locked: true },
    { linkColumn: "C.Karty", sourceColumn: "Nazov" },
  ]);

  const form = tovarForm();
  setFieldValue(form, 1, "12", true);
  applyHydratedLinkResponse(form, 1, "12", {
    data: { id: "12", Nazov: "Karta 12", Datum: "2026-09-18", Pocet_MJ: "5" },
    row_display_values: ["Karta 12"],
  });
  withDateOrder("day-month-year", () => {
    const [group] = pinnedLinkGroups(form, merged, formatter);
    assert.deepEqual(group.entries.map((e) => [e.label ?? e.sourceColumn, e.value, !!e.locked]), [
      ["Dátum karty", "18-09-2026", true],
      ["Na sklade", "5", true],
      ["Nazov", "Karta 12", false],
    ]);
  });
});
