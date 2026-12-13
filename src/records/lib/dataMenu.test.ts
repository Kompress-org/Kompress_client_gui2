import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { ColumnInfo } from "../../tables/api.ts";
import type { FieldDefinition, FormStateShape } from "./state.ts";

const {
  linkedRowSnapshot, buildPinnedDataMenuGroups, conversionGroupForField, normalizeConversionEvidence, buildFieldDataMenu,
} = loadSource("records/lib/dataMenu") as typeof import("./dataMenu.ts");
const { createEmptyFormState, setFieldValue } = loadSource("records/lib/state") as typeof import("./state.ts");
const { applyHydratedLinkResponse } = loadSource("records/lib/linkVersions") as typeof import("./linkVersions.ts");
const { configureDateOrder, formatFieldValue, getDateOrder } = loadSource("shared/temporal/temporal") as typeof import("../../shared/temporal/temporal.ts");
const { translate: tr } = loadSource("i18n") as typeof import("../../i18n/index.ts");
const {
  dataMenuTableKey, parseDataMenuExpandedPreference, readDataMenuExpandedPreference, writeDataMenuExpandedPreference,
  parsePinnedLinkFields, readPinnedLinkFields, writePinnedLinkFields, isLinkFieldPinned, togglePinnedLinkFieldInList,
  removePinnedLinkFieldFromList, RECORD_DATA_MENU_PINS_KEY,
} = loadSource("records/lib/recordDataMenuPreference") as typeof import("./recordDataMenuPreference.ts");

const CompanionRole = { Converted: 9, Conversion: 10, RateMode: 11, RateDate: 12, Rate: 13 } as const;

function column(overrides: Partial<ColumnInfo> = {}): ColumnInfo {
  return {
    name: "Name", declared_type: "text", storage_type: "TEXT", origin: "plain", filter_category: "editable",
    editability: "editable", link_target: null, link_mode: null, link_display_script: null, coupled_linked_columns: [], linked_value: null,
    script: null, used_by: [], child_reference: null, unique: false, rounded: false, quantity_ledger: false,
    boolean_ledger: null, fixed_currency: null, conversion_inputs: [], validation: null, carry: null,
    ...overrides,
  };
}

function field(dataKey: string, overrides: Partial<FieldDefinition> = {}): FieldDefinition {
  return { dataKey, originalDisplayName: dataKey, displayName: dataKey, dataType: "text", isLink: false, isComputed: false, ...overrides };
}

const kartaTypes: Record<string, string> = { Datum: "date", Pocet_MJ: "numeric", Nazov: "text" };
// Mirrors `useRecordFormatting(profile)`: each target column is formatted for its declared type.
const formatter = {
  formatField: (table: string, columnName: string, value: string) =>
    formatFieldValue(value, table === "Skladova_karta" ? kartaTypes[columnName] ?? "text" : "text"),
  tableColumns: (table: string) => table === "Skladova_karta" ? ["Nazov", "Datum", "Pocet_MJ"] : [],
};

function withDateOrder(order: "year-month-day" | "day-month-year", run: () => void) {
  const before = getDateOrder();
  configureDateOrder(order);
  try {
    run();
  } finally {
    configureDateOrder(before);
  }
}

function tovarForm(): FormStateShape {
  return createEmptyFormState("sklad", "Tovar", [
    field("Nazov"),
    field("C.Karty", {
      isLink: true, linkMode: 0, linkTargetTable: "Skladova_karta", linkDisplayColumns: ["Nazov"],
      columnInfo: column({ name: "C.Karty", origin: "link_lookup", link_target: "Skladova_karta", link_mode: "lookup" }),
    }),
    field("Cena", { dataType: "numeric" }),
  ]);
}

const kartaResponse = (id: string, datum: string, pocet: string) => ({
  data: { id, Nazov: `Karta ${id}`, Datum: datum, Pocet_MJ: pocet, deleted: "false", row_revision: "3" },
  row_display_values: [`Karta ${id}`],
});

test("pinned linked-record fields follow the link live, formatted in both date orders", () => {
  const form = tovarForm();
  const pins = [
    { linkColumn: "C.Karty", sourceColumn: "Datum" },
    { linkColumn: "C.Karty", sourceColumn: "Pocet_MJ" },
    { linkColumn: "Missing", sourceColumn: "Datum" },
  ];

  // An empty link keeps its pinned rows, with nothing to show yet.
  const empty = buildPinnedDataMenuGroups(form, pins, formatter);
  assert.equal(empty.length, 1);
  assert.equal(empty[0].status, undefined);
  assert.deepEqual(empty[0].entries.map((entry) => [entry.sourceColumn, entry.value, !!entry.loading]), [["Datum", "", false], ["Pocet_MJ", "", false]]);

  setFieldValue(form, 1, "12", true);
  const loading = buildPinnedDataMenuGroups(form, pins, formatter);
  assert.deepEqual(loading[0].entries.map((entry) => [entry.value, entry.loading]), [["…", true], ["…", true]]);

  assert.equal(applyHydratedLinkResponse(form, 1, "12", kartaResponse("12", "2026-09-18", "5")), true);
  withDateOrder("year-month-day", () => {
    const [group] = buildPinnedDataMenuGroups(form, pins, formatter);
    assert.equal(group.linkColumn, "C.Karty");
    assert.equal(group.linkLabel, "C.Karty");
    assert.equal(group.targetTable, "Skladova_karta");
    assert.equal(group.linkDisplay, "Karta 12");
    assert.equal(group.status, "current");
    assert.deepEqual(group.entries.map((entry) => [entry.sourceColumn, entry.value]), [["Datum", "2026-09-18"], ["Pocet_MJ", "5"]]);
  });
  withDateOrder("day-month-year", () => {
    const [group] = buildPinnedDataMenuGroups(form, pins, formatter, { "C.Karty": "18-09-2026 · Karta 12" });
    assert.equal(group.linkDisplay, "18-09-2026 · Karta 12");
    assert.deepEqual(group.entries.map((entry) => entry.value), ["18-09-2026", "5"]);
  });

  // Choosing another card clears the old values at once, then shows the new card's values.
  setFieldValue(form, 1, "13", true);
  assert.equal(form.hydratedLinkData?.["C.Karty"], undefined);
  assert.deepEqual(buildPinnedDataMenuGroups(form, pins, formatter)[0].entries.map((entry) => entry.value), ["…", "…"]);
  applyHydratedLinkResponse(form, 1, "13", kartaResponse("13", "2026-10-01", "7"));
  withDateOrder("day-month-year", () => {
    assert.deepEqual(buildPinnedDataMenuGroups(form, pins, formatter)[0].entries.map((entry) => entry.value), ["01-10-2026", "7"]);
  });
  assert.deepEqual(buildPinnedDataMenuGroups(form, [], formatter), []);
});

test("linked row snapshots order columns, hide bookkeeping and keep lookups current", () => {
  const form = tovarForm();
  form.values[1] = "12";
  form.resolvedLinks = {
    "C.Karty": {
      id: "12", status: "SUPERSEDED",
      saved: { version: "1", data: { id: "12", Pocet_MJ: "5", Datum: "2026-09-18", Nazov: "Karta", Extra: "x", row_revision: "2" }, row_display_values: ["Karta"] },
      newer: { version: "2", data: { Pocet_MJ: "9" }, row_display_values: ["Karta"] },
    },
  };
  withDateOrder("day-month-year", () => {
    const snapshot = linkedRowSnapshot(form, form.fields[1], formatter);
    assert.ok(snapshot);
    assert.equal(snapshot.status, "current", "a lookup reads the current row, so it is never behind");
    assert.equal(snapshot.copied, false);
    assert.equal(snapshot.savedVersion, undefined);
    assert.equal(snapshot.currentVersion, undefined);
    assert.deepEqual(snapshot.columns.map((col) => [col.column, col.value]), [
      ["Nazov", "Karta"], ["Datum", "18-09-2026"], ["Pocet_MJ", "5"], ["Extra", "x"],
    ]);
  });
  assert.equal(linkedRowSnapshot(form, form.fields[0], formatter), null, "plain columns have no linked row");
  form.values[1] = "";
  assert.equal(linkedRowSnapshot(form, form.fields[1], formatter), null);
});

test("copied link snapshots mark changed columns by the server's changed_fields, else by value", () => {
  const form = tovarForm();
  form.fields[1] = { ...form.fields[1], linkMode: 1 };
  form.values[1] = "12";
  form.resolvedLinks = {
    "C.Karty": {
      id: "12", status: 1,
      saved: { version: "4", data: { Nazov: "Karta", Pocet_MJ: "5", Datum: "2026-09-18" }, row_display_values: ["Karta"] },
      newer: { version: "6", data: { Nazov: "Karta B", Pocet_MJ: "7", Datum: "2026-09-18" }, row_display_values: ["Karta B"], changed_fields: ["Pocet_MJ"] },
    },
  };
  const snapshot = linkedRowSnapshot(form, form.fields[1], formatter);
  assert.ok(snapshot);
  assert.equal(snapshot.status, "superseded");
  assert.equal(snapshot.savedVersion, "4");
  assert.equal(snapshot.currentVersion, "6");
  assert.deepEqual(snapshot.columns.map((col) => [col.column, col.value, !!col.changed]), [
    ["Nazov", "Karta", false], ["Datum", formatter.formatField("Skladova_karta", "Datum", "2026-09-18"), false], ["Pocet_MJ", "5 → 7", true],
  ]);

  delete form.resolvedLinks["C.Karty"].newer!.changed_fields;
  const byValue = linkedRowSnapshot(form, form.fields[1], formatter);
  assert.deepEqual(byValue?.columns.filter((col) => col.changed).map((col) => [col.column, col.savedValue, col.currentValue]), [
    ["Nazov", "Karta", "Karta B"], ["Pocet_MJ", "5", "7"],
  ]);
});

test("a deleted, restricted or unavailable link still reports its status without a saved row", () => {
  const form = tovarForm();
  form.values[1] = "12";
  for (const [raw, status] of [["DELETED", "deleted"], [4, "restricted"], ["UNAVAILABLE", "unavailable"], ["bogus", "unavailable"]] as const) {
    form.resolvedLinks = { "C.Karty": { id: "12", status: raw } };
    const snapshot = linkedRowSnapshot(form, form.fields[1], formatter);
    assert.ok(snapshot, String(raw));
    assert.equal(snapshot.status, status);
    assert.deepEqual(snapshot.columns, []);
  }
  form.hydratedLinkData = { "C.Karty": { id: "12", data: { Nazov: "Known" } } };
  assert.deepEqual(linkedRowSnapshot(form, form.fields[1], formatter)?.columns.map((col) => col.value), ["Known"]);

  // A resolved link for another row never describes the one now chosen.
  form.values[1] = "13";
  assert.equal(linkedRowSnapshot(form, form.fields[1], formatter), null);
  form.hydratedLinkData = { "C.Karty": { id: "13", data: { Nazov: "Other" } } };
  const other = linkedRowSnapshot(form, form.fields[1], formatter);
  assert.equal(other?.status, "current");
  assert.equal(other?.recordId, "13");
  assert.deepEqual(other?.columns.map((col) => col.value), ["Other"]);
});

function conversionFields(): FieldDefinition[] {
  return [
    field("Amount", { dataType: "money" }),
    field("Amount_converted", { dataType: "money", generatedFrom: "Amount", generatedRole: CompanionRole.Converted, isComputed: true }),
    field("Amount_conversion", { dataType: "bigint", generatedFrom: "Amount", generatedRole: CompanionRole.Conversion, isComputed: true }),
    field("Amount_rate_mode", { generatedFrom: "Amount", generatedRole: CompanionRole.RateMode }),
    field("Amount_rate_date", { dataType: "date", generatedFrom: "Amount", generatedRole: CompanionRole.RateDate }),
    field("Amount_rate", { dataType: "numeric", generatedFrom: "Amount", generatedRole: CompanionRole.Rate }),
    field("Note"),
  ];
}

test("conversion groups gather every companion of a converted amount", () => {
  const fields = conversionFields();
  const expected = {
    amountKey: "Amount", convertedKey: "Amount_converted", proofKey: "Amount_conversion",
    modeKey: "Amount_rate_mode", rateDateKey: "Amount_rate_date", rateKey: "Amount_rate",
  };
  for (let index = 0; index < 6; index += 1) assert.deepEqual(conversionGroupForField(fields, index), expected, fields[index].dataKey);
  assert.equal(conversionGroupForField(fields, 6), null);
  assert.equal(conversionGroupForField(fields, 99), null);
  assert.equal(conversionGroupForField([field("Amount", { dataType: "money" })], 0), null, "an amount without conversion is no group");
});

test("conversion evidence normalizes snake_case and camelCase responses", () => {
  assert.equal(normalizeConversionEvidence(null), null);
  assert.equal(normalizeConversionEvidence({ original: { amount: "1" } }), null);
  assert.deepEqual(normalizeConversionEvidence({
    evidence_id: 77, column_name: "Amount_converted", original: { amount: "10.50", currency: "USD" }, converted: { amount: "9.66", currency: "EUR" },
    conversion_basis_date: "2026-09-18", rate_date: "2026-09-17", source_id: "ecb", accounting_units: "0.92", foreign_units: "1",
    foreign_currency: "USD", selection_reason: "Official rate",
  }), {
    evidenceId: "77", columnName: "Amount_converted", originalAmount: "10.50", originalCurrency: "USD", convertedAmount: "9.66", convertedCurrency: "EUR",
    basisDate: "2026-09-18", rateDate: "2026-09-17", sourceId: "ecb", accountingUnits: "0.92", foreignUnits: "1", foreignCurrency: "USD",
    selectionReason: "Official rate",
  });
  assert.equal(normalizeConversionEvidence({ evidenceId: "8", rateDate: "2026-01-02" })?.rateDate, "2026-01-02");
});

type MenuInput = Parameters<typeof buildFieldDataMenu>[0];

function menu(form: FormStateShape, fieldIndex: number, overrides: Partial<MenuInput> = {}) {
  const valuesByKey = Object.fromEntries(form.fields.map((item, index) => [item.dataKey, form.values[index] ?? ""]));
  return buildFieldDataMenu({
    form, fieldIndex, valuesByKey, linkDisplayByKey: {}, modifiedKeys: new Set(), facts: [], formatter, ...overrides,
  });
}

const row = (built: ReturnType<typeof buildFieldDataMenu>, key: string) => built.rows.find((item) => item.key === key);

test("the FX proof appears only for the saved proof id, formatted in the configured date order", () => {
  const form = createEmptyFormState("p", "Invoices", conversionFields());
  form.values[2] = "77";
  const evidence = normalizeConversionEvidence({
    evidence_id: "77", original: { amount: "10.50", currency: "USD" }, converted: { amount: "9.66", currency: "EUR" },
    conversion_basis_date: "2026-09-18", rate_date: "2026-09-17", source_id: "ecb", accounting_units: "0.92", foreign_units: "1", foreign_currency: "USD",
  });
  withDateOrder("day-month-year", () => {
    const built = menu(form, 1, { conversionEvidence: evidence });
    assert.equal(row(built, "fx-original")?.value, "10.50 USD");
    assert.equal(row(built, "fx-converted")?.value, "9.66 EUR");
    assert.equal(row(built, "fx-rate")?.value, "1 USD = 0.92 EUR");
    assert.equal(row(built, "fx-basis-date")?.value, "18-09-2026");
    assert.equal(row(built, "fx-rate-date")?.value, "17-09-2026");
    assert.equal(row(built, "fx-proof-id")?.value, "#77");
    assert.equal(built.rows[0].key, "fx-original", "the proof leads the menu like the terminal client's conversion menu");
  });
  withDateOrder("year-month-day", () => {
    assert.equal(row(menu(form, 0, { conversionEvidence: evidence }), "fx-basis-date")?.value, "2026-09-18");
  });
  assert.equal(row(menu(form, 0, { conversionEvidenceLoading: true }), "fx-loading")?.value, tr("common-loading"));
  const stale = menu(form, 0, { conversionEvidence: { ...evidence!, evidenceId: "76" } });
  assert.equal(stale.rows.some((item) => item.key.startsWith("fx-")), false);
  form.values[2] = "";
  assert.equal(menu(form, 0, { conversionEvidence: evidence, conversionEvidenceLoading: true }).rows.some((item) => item.key.startsWith("fx-")), false);
  assert.equal(menu(form, 6, { conversionEvidence: evidence }).rows.some((item) => item.key.startsWith("fx-")), false);
});

test("script fields show formula, live inputs with source formulas, and the override diff", () => {
  const source = { table: "Tovar", column: "Pocet_MJ", script: "(* a b)", readable_formula: "a × b", formula_preview: "a × b", description: "" };
  const fields = [
    field("Pocet_MJ", { dataType: "numeric", columnInfo: column({ name: "Pocet_MJ", used_by: ["Spolu"] }) }),
    field("C.Karty", { isLink: true, linkTargetTable: "Skladova_karta", columnInfo: column({ name: "C.Karty", origin: "link_lookup", link_target: "Skladova_karta", link_mode: "lookup" }) }),
    field("Spolu", {
      dataType: "numeric", isComputed: true, fieldType: "decimal(12,2)", overridableScript: true,
      columnInfo: column({
        name: "Spolu", origin: "script_overridable", editability: "auto_editable", rounded: true,
        script: {
          id: 1, script: "(* Pocet_MJ Cena)", readable_formula: "Pocet_MJ × Cena", formula_preview: "Pocet_MJ × Cena", description: "Line total",
          client_evaluable: true, overridable: true,
          inputs: [
            { kind: "this_row", column: "Pocet_MJ", source_script: source },
            { kind: "linked_column", link_column: "C.Karty", target_table: "Skladova_karta", column: "Cena", source_script: null },
            { kind: "this_row", column: "Gone", source_script: null },
            { kind: "quantity_effect", operation: "add", target_table: "Sklad", column: "Stav" },
          ],
        },
      }),
    }),
  ];
  const form = createEmptyFormState("p", "Tovar", fields);
  form.values = ["3", "12", "40"];
  const built = menu(form, 2, {
    linkDisplayByKey: { "C.Karty": "Karta 12" }, modifiedKeys: new Set(["Pocet_MJ"]),
    override: { expected: "36", actual: "40" }, facts: [["Weekday", "Friday"]],
  });
  assert.equal(row(built, "type")?.value, "decimal(12,2)");
  assert.equal(row(built, "fact:Weekday")?.value, "Friday");
  assert.equal(row(built, "origin")?.value, tr("field-summary-auto-editable"));
  assert.equal(row(built, "editability")?.value, tr("field-inspector-auto-editable"));
  assert.equal(row(built, "flags")?.value, tr("field-inspector-rounded"));
  assert.equal(row(built, "script-desc")?.value, "Line total");
  assert.equal(row(built, "script-formula")?.value, "Pocet_MJ × Cena");
  const first = row(built, "script-input:0");
  assert.equal(first?.value, "Pocet_MJ = 3");
  assert.equal(first?.tone, "warning");
  assert.equal(first?.suffix, tr("field-inspector-input-modified"));
  assert.equal(first?.jumpDataKey, "Pocet_MJ");
  assert.equal(row(built, "script-input-src:0")?.value, "Pocet_MJ: a × b");
  assert.equal(row(built, "script-input:1")?.value, "C.Karty → Skladova_karta.Cena = Karta 12");
  assert.equal(row(built, "script-input:1")?.jumpDataKey, undefined);
  assert.equal(row(built, "script-input:2")?.value, "Gone = —");
  assert.equal(row(built, "script-input:2")?.jumpDataKey, undefined, "inputs not on the form are not jump targets");
  assert.equal(built.rows.filter((item) => item.key.startsWith("script-input:")).length, 3, "ledger effects are not inputs");
  assert.equal(row(built, "override-expected")?.value, "36");
  assert.equal(row(built, "override-current")?.value, "40");

  const usedBy = row(menu(form, 0), "used-by");
  assert.deepEqual(usedBy?.columnLinks, [{ dataKey: "Spolu", name: "Spolu" }]);
});

test("linked values name their source once, with its formula and copied override", () => {
  const fields = [
    field("C.Karty", { isLink: true, linkMode: 1, linkTargetTable: "Skladova_karta", columnInfo: column({ name: "C.Karty", origin: "link_copied", link_target: "Skladova_karta", link_mode: "copied" }) }),
    field("Datum", {
      dataType: "date", isComputed: true, linkedValue: { linkColumn: "C.Karty", sourceColumn: "Datum", overridable: true },
      columnInfo: column({
        name: "Datum", declared_type: "date", origin: "linked_value", editability: "auto_editable",
        linked_value: {
          link_column: "C.Karty", source_column: "Datum", source_table: "Skladova_karta", mode: "copied",
          source_script: { table: "Skladova_karta", column: "Datum", script: "(today)", readable_formula: "", formula_preview: "", description: "" },
        },
      }),
    }),
  ];
  const form = createEmptyFormState("p", "Tovar", fields);
  form.values = ["12", "2026-09-18"];
  form.resolvedLinks = { "C.Karty": { id: "12", status: "SUPERSEDED", saved: { version: "1", data: {}, row_display_values: [] }, newer: { version: "2", data: {}, row_display_values: [] } } };
  const built = menu(form, 1, { override: { expected: "2026-09-17", actual: "2026-09-18" } });
  assert.equal(row(built, "origin"), undefined, "the Source row already says where the value comes from");
  assert.equal(row(built, "linked-source")?.value, "C.Karty → Skladova_karta.Datum");
  assert.equal(row(built, "linked-source")?.jumpDataKey, "C.Karty");
  assert.equal(row(built, "linked-status")?.value, tr("field-summary-newer-version"));
  assert.equal(row(built, "linked-source-formula")?.value, "(today)");
  assert.equal(row(built, "copied-expected")?.value, "2026-09-17");
  assert.equal(row(built, "copied-current")?.value, "2026-09-18");
});

test("link fields show versions, status and a pinnable linked row", () => {
  const fields = [
    field("C.Karty", {
      isLink: true, linkMode: 1, linkTargetTable: "Skladova_karta",
      columnInfo: column({ name: "C.Karty", origin: "link_copied", link_target: "Skladova_karta", link_mode: "copied", coupled_linked_columns: ["Datum"] }),
    }),
    field("Datum", { linkedValue: { linkColumn: "C.Karty", sourceColumn: "Datum" } }),
  ];
  const form = createEmptyFormState("p", "Tovar", fields);
  form.values = ["12", ""];
  form.resolvedLinks = {
    "C.Karty": {
      id: "12", status: "SUPERSEDED",
      saved: { version: "4", data: { Datum: "2026-09-18", Pocet_MJ: "5" }, row_display_values: [] },
      newer: { version: "5", data: { Datum: "2026-09-18", Pocet_MJ: "8" }, row_display_values: [], changed_fields: ["Pocet_MJ"] },
    },
  };
  const built = menu(form, 0, { pinnedFields: [{ linkColumn: "C.Karty", sourceColumn: "Pocet_MJ" }] });
  assert.equal(row(built, "origin")?.value, tr("field-summary-copied", { table: "Skladova_karta" }));
  assert.deepEqual(row(built, "also-fills")?.columnLinks, [{ dataKey: "Datum", name: "Datum" }]);
  assert.equal(row(built, "link-saved-version")?.value, "v4");
  assert.equal(row(built, "link-status")?.value, tr("field-summary-newer-version"));
  assert.equal(row(built, "link-status")?.tone, "warning");
  assert.equal(row(built, "link-current-version")?.value, "v5");
  assert.ok(built.linkedRow);
  assert.equal(built.linkedRow.recordId, "12");
  assert.deepEqual(built.linkedRow.rows.map((col) => [col.column, col.value, col.pinned]), [
    ["Datum", formatter.formatField("Skladova_karta", "Datum", "2026-09-18"), false], ["Pocet_MJ", "5 → 8", true],
  ]);

  form.resolvedLinks = { "C.Karty": { id: "12", status: "DELETED" } };
  const deleted = menu(form, 0);
  assert.equal(row(deleted, "link-status")?.value, tr("data-menu-status-deleted"));
  assert.equal(row(deleted, "link-status")?.tone, "destructive");
  assert.equal(deleted.linkedRow, null);

  // A current lookup needs no status row.
  form.fields[0] = { ...form.fields[0], linkMode: 0, columnInfo: column({ name: "C.Karty", origin: "link_lookup", link_target: "Skladova_karta", link_mode: "lookup" }) };
  form.resolvedLinks = { "C.Karty": { id: "12", status: 0, saved: { version: "4", data: { Datum: "2026-09-18" }, row_display_values: [] } } };
  const lookup = menu(form, 0);
  assert.equal(row(lookup, "link-status"), undefined);
  assert.equal(row(lookup, "link-saved-version"), undefined);
  assert.equal(lookup.linkedRow?.rows.length, 1);
});

test("ledgers, child tables, rules and the new-row carry rule are listed", () => {
  const fields = [
    field("Stav", {
      dataType: "numeric", isComputed: true,
      columnInfo: column({
        name: "Stav", origin: "ledger", editability: "read_only", unique: true, boolean_ledger: "any",
        ledger_sources: [
          { operation: "add", table: "Prijem", column: "Pocet_MJ", link_column: "Karta" },
          { operation: "sub", table: "Vydaj", column: "Pocet_MJ", link_column: "Karta" },
        ],
        ledger_targets: [{ operation: "add", target_table: "Sklad", target_column: "Spolu", link_column: "Sklad" }],
        child_reference: { profile: "p", table: "Pohyby", link_column: "Karta" },
        validation: { required: true, required_by: [], locked: false, min_length: null, max_length: null, has_pattern: false, pattern_description: null, allowed_values: [], mask_pattern: null, external_validation: false },
        carry: { rule: "today" },
      }),
    }),
  ];
  const form = createEmptyFormState("p", "Karty", fields);
  const built = menu(form, 0);
  assert.equal(row(built, "editability")?.value, tr("field-inspector-read-only"));
  assert.equal(row(built, "flags")?.value, tr("field-inspector-unique"));
  assert.equal(row(built, "ledger-source:0")?.value, `+ Prijem.Pocet_MJ (${tr("field-inspector-via", { link: "Karta" })})`);
  assert.equal(row(built, "ledger-source:0")?.tone, "success");
  assert.equal(row(built, "ledger-source:1")?.value, `− Vydaj.Pocet_MJ (${tr("field-inspector-via", { link: "Karta" })})`);
  assert.equal(row(built, "ledger-source:1")?.tone, "destructive");
  assert.equal(row(built, "ledger-target:0")?.value, `+ Sklad.Spolu (${tr("field-inspector-via", { link: "Sklad" })})`);
  assert.equal(row(built, "boolean-ledger")?.value, "ANY");
  assert.equal(row(built, "child-table")?.value, "Pohyby.Karta");
  assert.equal(row(built, "rules")?.value, tr("field-rule-required"));
  assert.equal(row(built, "carry")?.value, tr("field-carry-today"));
  assert.equal(row(menu(createEmptyFormState("p", "T", [field("Plain")]), 0), "origin"), undefined, "plain columns have no origin row");
});

test("the accounting period describes its own id and the table's accounting date", () => {
  const period = { id: "5", start: "2026-01-01", end: "2026-12-31", status: "open" as const };
  const journal = createEmptyFormState("p", "journal_books", [field("accounting_period_id", { dataType: "bigint" }), field("Note")]);
  journal.values = ["5", ""];
  withDateOrder("day-month-year", () => {
    const built = menu(journal, 0, { accountingPeriod: period });
    assert.equal(row(built, "accounting-period")?.value, `01-01-2026 – 31-12-2026 · ${tr("data-menu-period-open")}`);
    assert.equal(row(built, "accounting-period")?.tone, "default");
  });
  journal.values[0] = "6";
  assert.equal(row(menu(journal, 0, { accountingPeriod: period }), "accounting-period"), undefined, "another period's id is not described by this one");
  assert.equal(row(menu(journal, 1, { accountingPeriod: period }), "accounting-period"), undefined);

  const invoices = createEmptyFormState("p", "invoices", [field("tax_date", { dataType: "date" }), field("Note")]);
  withDateOrder("year-month-day", () => {
    const built = menu(invoices, 0, { accountingPeriod: { ...period, status: "closed" }, accountingDateColumn: "tax_date" });
    assert.equal(row(built, "accounting-period")?.value, `2026-01-01 – 2026-12-31 · ${tr("data-menu-period-closed")}`);
    assert.equal(row(built, "accounting-period")?.tone, "warning");
  });
  assert.equal(row(menu(invoices, 1, { accountingPeriod: period, accountingDateColumn: "tax_date" }), "accounting-period"), undefined);
  assert.equal(row(menu(invoices, 0, { accountingDateColumn: "tax_date" }), "accounting-period"), undefined);
});

test("Data Menu preferences persist expansion and per-table pins", () => {
  const store = new Map<string, string>();
  const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } };
  assert.equal(dataMenuTableKey("sklad", "Tovar"), "sklad/Tovar");

  assert.equal(parseDataMenuExpandedPreference("true"), true);
  assert.equal(parseDataMenuExpandedPreference("false"), false);
  assert.equal(parseDataMenuExpandedPreference("yes"), null);
  assert.equal(readDataMenuExpandedPreference(storage), null);
  writeDataMenuExpandedPreference(false, storage);
  assert.equal(readDataMenuExpandedPreference(storage), false);
  assert.equal(readDataMenuExpandedPreference(null), null);
  assert.equal(readDataMenuExpandedPreference({ getItem: () => { throw new Error("denied"); } }), null);

  let pins = togglePinnedLinkFieldInList(undefined, "C.Karty", "Datum");
  pins = togglePinnedLinkFieldInList(pins, "C.Karty", "Pocet_MJ");
  assert.deepEqual(pins, [{ linkColumn: "C.Karty", sourceColumn: "Datum" }, { linkColumn: "C.Karty", sourceColumn: "Pocet_MJ" }]);
  assert.equal(isLinkFieldPinned(pins, "C.Karty", "Datum"), true);
  assert.equal(isLinkFieldPinned(pins, "Datum", "C.Karty"), false);
  assert.deepEqual(togglePinnedLinkFieldInList(pins, "C.Karty", "Datum"), [{ linkColumn: "C.Karty", sourceColumn: "Pocet_MJ" }]);
  assert.deepEqual(removePinnedLinkFieldFromList(pins, "C.Karty", "Pocet_MJ"), [{ linkColumn: "C.Karty", sourceColumn: "Datum" }]);
  assert.deepEqual(removePinnedLinkFieldFromList(undefined, "C.Karty", "Datum"), []);

  writePinnedLinkFields({ "sklad/Tovar": pins }, storage);
  assert.deepEqual(readPinnedLinkFields(storage), { "sklad/Tovar": pins });

  store.set(RECORD_DATA_MENU_PINS_KEY, JSON.stringify({
    "sklad/Tovar": [{ linkColumn: " C.Karty ", sourceColumn: "Datum" }, { linkColumn: "C.Karty", sourceColumn: "Datum" }, { linkColumn: "", sourceColumn: "x" }, null, "junk"],
    "sklad/Empty": [],
    "sklad/Bad": "nope",
  }));
  assert.deepEqual(readPinnedLinkFields(storage), { "sklad/Tovar": [{ linkColumn: "C.Karty", sourceColumn: "Datum" }] });
  assert.deepEqual(parsePinnedLinkFields("{not json"), {});
  assert.deepEqual(parsePinnedLinkFields("[]"), {});
  assert.deepEqual(parsePinnedLinkFields(null), {});
});
