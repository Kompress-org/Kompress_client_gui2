import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import { LinkMode } from "../../tables/lib/linkMode.ts";
import type { ColumnInfo, ColumnValidationRules, ScriptInputKind } from "../../tables/api.ts";
import type { FieldDefinition } from "./state.ts";
import type { FieldFilterCategory, FieldOriginKind } from "./fieldInfo.ts";

const {
  classifyFieldOrigin, fieldTagInfo, fieldSummaryInfo, fieldFilterCategory,
  linkedFieldSource, scriptInputEntries, downstreamScriptTargets, coupledLinkedColumns,
  validationRuleLines, carryRuleSummary, fieldDetails,
} = loadSource("records/lib/fieldInfo") as typeof import("./fieldInfo.ts");
const { translate: tr } = loadSource("i18n") as typeof import("../../i18n/index.ts");

const plain: FieldDefinition = {
  dataKey: "Name", originalDisplayName: "Name", displayName: "Name", dataType: "text",
  isLink: false, isComputed: false,
};

// A column as `kompress_app::field_info::ColumnInfo` serializes it: snake_case, with `null` for absent values.
function column(overrides: Partial<ColumnInfo> = {}): ColumnInfo {
  return {
    name: "Name", declared_type: "text", storage_type: "TEXT", origin: "plain", filter_category: "editable",
    editability: "editable", link_target: null, link_mode: null, link_display_script: null, coupled_linked_columns: [], linked_value: null,
    script: null, used_by: [], child_reference: null, unique: false, rounded: false, quantity_ledger: false,
    boolean_ledger: null, fixed_currency: null, validation: null, carry: null,
    ...overrides,
  };
}

function described(info: ColumnInfo, overrides: Partial<FieldDefinition> = {}): FieldDefinition {
  return { ...plain, dataKey: info.name, originalDisplayName: info.name, displayName: info.name, ...overrides, columnInfo: info };
}

const noRules: ColumnValidationRules = {
  required: false, required_by: [], locked: false, min_length: null, max_length: null, has_pattern: false,
  pattern_description: null, allowed_values: [], mask_pattern: null, external_validation: false,
};

test("column info decides origin and filter category, with synthetic currency and page read-only overrides", () => {
  const cases: [Partial<ColumnInfo>, FieldOriginKind, FieldFilterCategory][] = [
    [{ origin: "link_lookup", filter_category: "links", link_target: "Customers", link_mode: "lookup" }, "link-lookup", "links"],
    [{ origin: "link_copied", filter_category: "links", link_target: "Customers", link_mode: "copied" }, "link-copied", "links"],
    [{ origin: "linked_value", filter_category: "links" }, "linked-value", "links"],
    [{ origin: "script_strict", filter_category: "formulas" }, "script-strict", "formulas"],
    [{ origin: "script_overridable", filter_category: "formulas" }, "script-overridable", "formulas"],
    [{ origin: "child_reference", filter_category: "system" }, "child-reference", "system"],
    [{ origin: "ledger", filter_category: "system" }, "ledger", "system"],
    [{ origin: "fx", filter_category: "system" }, "fx", "system"],
    [{ origin: "read_only", filter_category: "system" }, "readonly", "system"],
    [{}, "plain", "editable"],
  ];
  for (const [overrides, kind, category] of cases) {
    const field = described(column(overrides));
    assert.equal(classifyFieldOrigin(field), kind);
    assert.equal(fieldFilterCategory(field), category);
  }
  // A field the page (e.g. grid) made read-only overrides plain origin and editability.
  const gridProtected = described(column(), { isComputed: true });
  assert.equal(classifyFieldOrigin(gridProtected), "readonly");
  assert.equal(fieldFilterCategory(gridProtected), "system");
  assert.equal(fieldDetails(gridProtected).editability, "read-only");
  // Synthetic currency fields created by layOutMoneyFields have no server column.
  const fixedCurrency = { ...plain, isComputed: true, fixedCurrency: "EUR" };
  assert.equal(classifyFieldOrigin(fixedCurrency), "fx");
  assert.equal(fieldFilterCategory(fixedCurrency), "system");
  assert.equal(fieldDetails(fixedCurrency).fixedCurrency, "EUR");
  assert.equal(fieldDetails(fixedCurrency).editability, "read-only");
  assert.equal(classifyFieldOrigin({ ...plain, isComputed: true, sourceCurrency: true }), "fx");
  // Without columnInfo, plain/read-only fall back cleanly without schema parsing.
  assert.equal(classifyFieldOrigin(plain), "plain");
  assert.equal(fieldTagInfo(plain), null);
  assert.equal(classifyFieldOrigin({ ...plain, isComputed: true }), "readonly");
});

test("tags describe links, linked values, scripts, and system columns", () => {
  const lookup = described(column({ name: "Customer_Link", origin: "link_lookup", filter_category: "links", link_target: "Customers", link_mode: "lookup" }));
  const copied = described(column({ name: "Customer_Link", origin: "link_copied", filter_category: "links", link_target: "Customers", link_mode: "copied" }));
  assert.deepEqual(fieldTagInfo(lookup, { stale: true }), {
    kind: "link-lookup", label: tr("field-tag-lookup"),
    title: tr("field-tag-lookup-title", { table: "Customers" }), tone: "muted",
  });
  assert.deepEqual(fieldTagInfo(copied), {
    kind: "link-copied", label: tr("field-tag-copied"),
    title: tr("field-tag-copied-title", { table: "Customers" }), tone: "muted",
  });
  assert.deepEqual(fieldTagInfo(copied, { stale: true }), {
    kind: "link-copied", label: tr("field-tag-copied"),
    title: tr("field-tag-copied-stale-title", { table: "Customers" }), tone: "warning",
  });

  const linkedValue = (mode: "lookup" | "copied" | null, sourceTable: string | null = "Customers") => described(column({
    name: "customer_name", origin: "linked_value", filter_category: "links", editability: "read_only",
    linked_value: { link_column: "Customer_Link", source_column: "Name", source_table: sourceTable, mode, source_script: null },
  }));
  const linkedCases: [FieldDefinition, string, string][] = [
    [linkedValue("lookup"), "field-tag-from-lookup-title", "Customers.Name"],
    [linkedValue("copied"), "field-tag-from-copied-title", "Customers.Name"],
    [linkedValue(null), "field-tag-from-title", "Customers.Name"],
    [linkedValue("lookup", null), "field-tag-from-lookup-title", "Name"],
  ];
  for (const [field, titleKey, source] of linkedCases) {
    assert.deepEqual(fieldTagInfo(field), {
      kind: "linked-value", label: tr("field-tag-from", { link: "Customer_Link" }),
      title: tr(titleKey, { link: "Customer_Link", source }), tone: "muted",
    });
  }
  assert.deepEqual(linkedFieldSource(linkedValue(null)), { linkColumn: "Customer_Link", source: "Customers.Name" });
  assert.deepEqual(linkedFieldSource(linkedValue("copied")), { linkColumn: "Customer_Link", source: "Customers.Name", mode: LinkMode.Copied });
  assert.equal(linkedFieldSource(lookup), null);

  const script = {
    id: 3, script: "(* price\n quantity)", readable_formula: "price * quantity", formula_preview: "price * quantity",
    description: "Line total", client_evaluable: false, overridable: false, inputs: [],
  };
  const total = described(column({ name: "Total", origin: "script_strict", filter_category: "formulas", editability: "read_only", script }));
  assert.deepEqual(fieldTagInfo(total), {
    kind: "script-strict", label: tr("field-tag-formula"),
    title: tr("field-tag-formula-server-title", { script: script.script }), tone: "muted",
  });
  const overridable = described(column({
    name: "Total", origin: "script_overridable", filter_category: "formulas", editability: "auto_editable",
    script: { ...script, client_evaluable: true, overridable: true },
  }));
  assert.deepEqual(fieldTagInfo(overridable), {
    kind: "script-overridable", label: tr("field-tag-auto-editable"),
    title: tr("field-tag-auto-editable-title", { script: script.script }), tone: "muted",
  });
  assert.equal(fieldTagInfo(overridable, { overridden: true }), null);
  // The dot is kept for a changed source. A value set by hand is marked beside the value.
  assert.equal(fieldTagInfo(linkedValue("copied"), { overridden: true })?.tone, "muted");

  const children = described(column({
    name: "Lines", origin: "child_reference", filter_category: "system", editability: "read_only",
    child_reference: { profile: "sales", table: "Items", link_column: "Order" },
  }));
  assert.deepEqual(fieldTagInfo(children), {
    kind: "child-reference", label: tr("field-tag-children"),
    title: tr("field-tag-children-title", { table: "Items" }), tone: "muted",
  });
});

test("summaries describe links, linked values, overrides, formulas, and validation locks", () => {
  const table = "Customers";
  const lookup = described(column({ name: "Customer", origin: "link_lookup", filter_category: "links", link_target: table, link_mode: "lookup" }));
  const copied = described(column({ name: "Customer", origin: "link_copied", filter_category: "links", link_target: table, link_mode: "copied" }));
  assert.deepEqual(fieldSummaryInfo(lookup), {
    kind: "link-lookup", kindText: tr("field-summary-lookup", { table }),
    note: tr("field-summary-lookup-note"), noteTone: "muted",
  });
  const resolvedLink = { id: 1, status: 0, accepted: { source_revision: "3", data: {}, row_display_values: [] } };
  const versioned = {
    kind: "link-copied", kindText: tr("field-summary-copied-revision", { table, revision: "3" }),
    note: tr("record-accepted-values"), noteTone: "muted",
  };
  assert.deepEqual(fieldSummaryInfo(copied, { resolvedLink }), versioned);
  assert.deepEqual(fieldSummaryInfo(copied, { resolvedLink, hasNewerLink: true }), {
    ...versioned, note: tr("field-summary-source-changed"), noteTone: "warning",
  });

  const linked = described(column({
    name: "customer_name", origin: "linked_value", filter_category: "links", editability: "read_only",
    linked_value: { link_column: "Customer", source_column: "Name", source_table: table, mode: "copied", source_script: null },
  }));
  assert.deepEqual(fieldSummaryInfo(linked, { hasNewerLink: true }), {
    kind: "linked-value", kindText: tr("field-summary-from-copied", { link: "Customer", source: "Customers.Name" }),
    typeText: "text", note: tr("field-summary-source-changed"), noteTone: "warning",
  });

  const script = {
    id: 4, script: "(+ (* price quantity) shipping)", readable_formula: "price * quantity + shipping",
    formula_preview: "price * quantity + shipping", description: "  Order\n total  ", client_evaluable: true, overridable: false,
    inputs: [
      { kind: "this_row", column: "price", source_script: null },
      { kind: "this_row", column: "quantity", source_script: null },
      { kind: "this_row", column: "price", source_script: null },
      { kind: "linked_column", link_column: "Customer_Link", target_table: "Customers", column: "Discount", source_script: null },
      { kind: "related_aggregate", operation: "sum", via_table: "Items", column: "Amount" },
      { kind: "quantity_effect", operation: "add", target_table: "Stock", column: "Balance" },
    ] satisfies ScriptInputKind[],
  };
  const summary = (overrides: Partial<typeof script>) => fieldSummaryInfo(described(column({
    name: "Total", origin: "script_strict", filter_category: "formulas", editability: "read_only", script: { ...script, ...overrides },
  })));
  const base = { kind: "script-strict", kindText: tr("field-summary-formula-locked"), typeText: "text" };
  assert.deepEqual(summary({}), { ...base, formulaPreview: "price * quantity + shipping" });
  assert.deepEqual(summary({ formula_preview: "" }), { ...base, descriptionText: "Order total" });
  assert.deepEqual(summary({ description: "", formula_preview: "" }), {
    ...base, descriptionText: tr("field-summary-uses", { inputs: "price, quantity, Customers.Discount, Items.Amount, …" }),
  });
  assert.deepEqual(summary({ description: "", formula_preview: "", inputs: script.inputs.slice(0, 2) }), {
    ...base, descriptionText: tr("field-summary-uses", { inputs: "price, quantity" }),
  });
  assert.deepEqual(summary({ description: "", formula_preview: "", inputs: [] }), base);

  const overridable = described(column({
    name: "Total", origin: "script_overridable", filter_category: "formulas", editability: "auto_editable",
    script: { ...script, overridable: true },
  }));
  assert.deepEqual(fieldSummaryInfo(overridable, { override: { expected: "9.50", actual: "10.00" } }), {
    kind: "script-overridable", kindText: tr("field-summary-auto-editable"), typeText: "text",
    formulaPreview: "price * quantity + shipping",
    note: tr("field-summary-overridden", { expected: "9.50" }), noteTone: "warning",
  });

  const plainSummary = { kind: "plain", kindText: "text" };
  const withRules = (rules: Partial<typeof noRules>) => described(column({ validation: { ...noRules, ...rules } }));
  assert.deepEqual(fieldSummaryInfo(withRules({ required: true })), { ...plainSummary, note: tr("field-summary-required"), noteTone: "muted" });
  assert.deepEqual(fieldSummaryInfo(withRules({ required_by: ["City", "Country"] })), {
    ...plainSummary, note: tr("field-rule-required-by", { columns: "City, Country" }), noteTone: "muted",
  });
  assert.deepEqual(fieldSummaryInfo(withRules({ max_length: 8 })), { ...plainSummary, note: tr("field-summary-validated"), noteTone: "muted" });
  assert.deepEqual(fieldSummaryInfo(withRules({ required: true, external_validation: true })), {
    ...plainSummary, note: tr("field-summary-required-validated"), noteTone: "muted",
  });
  assert.deepEqual(fieldSummaryInfo(withRules({ locked: true })), { ...plainSummary, note: tr("field-summary-locked"), noteTone: "muted" });
  assert.deepEqual(fieldSummaryInfo(withRules({ required: true }), { filterLocked: true }), { ...plainSummary, note: tr("field-summary-locked"), noteTone: "muted" });
  for (const [lockedBy, note] of [["Zakazka", tr("field-locked-from", { table: "Zakazka" })], ["", tr("field-summary-locked")]]) {
    assert.deepEqual(fieldSummaryInfo(withRules({ required: true }), { filterLocked: true, lockedBy }), { ...plainSummary, note, noteTone: "muted" });
  }
});

test("script inputs show live row values and kompress_app operations", () => {
  const field = described(column({
    name: "Total", origin: "script_strict", filter_category: "formulas", editability: "read_only",
    script: {
      id: 1, script: "value", readable_formula: "value", formula_preview: "value", description: "", client_evaluable: true, overridable: false,
      inputs: [
        { kind: "this_row", column: "Quantity", source_script: null },
        { kind: "linked_column", link_column: "Customer_Link", target_table: "Customers", column: "Name", source_script: null },
        { kind: "related_aggregate", operation: "sum", via_table: "Items", column: "Amount" },
        { kind: "related_aggregate", operation: "count_rows", via_table: "Items", column: null },
        { kind: "quantity_effect", operation: "add", target_table: "Customers", column: "Balance" },
        { kind: "quantity_effect", operation: "sub", target_table: "Customers", column: "Balance" },
        { kind: "quantity_effect", operation: "boolean", target_table: "Customers", column: "Balance" },
      ],
    },
  }));
  assert.deepEqual(scriptInputEntries(field, {
    valuesByKey: { Quantity: "12", Customer_Link: "42" },
    linkDisplayByKey: { Customer_Link: "Acme" },
    modifiedKeys: new Set(["Quantity"]),
  }), [
    { label: "Quantity", source: tr("field-inspector-this-row"), columnKey: "Quantity", value: "12", modified: true },
    { label: "Customer_Link → Customers.Name", source: "Customers", value: "Acme", modified: false },
    { label: "sum(Items.Amount)", source: "Items" },
    { label: "count_rows(Items)", source: "Items" },
    { label: "add(Customers.Balance)", source: "Customers", isEffect: true },
    { label: "subtract(Customers.Balance)", source: "Customers", isEffect: true },
    { label: "boolean(Customers.Balance)", source: "Customers", isEffect: true },
  ]);
  assert.deepEqual(scriptInputEntries(described(column())), []);
});

test("downstream targets, coupled links, details, validation rules, and carry rules come from columnInfo", () => {
  const link = described(column({
    name: "Customer_Link", origin: "link_lookup", filter_category: "links", link_target: "Customers", link_mode: "lookup",
    used_by: ["Direct", "Linked"], coupled_linked_columns: ["customer_name", "missing"],
  }));
  assert.deepEqual(downstreamScriptTargets(link), ["Direct", "Linked"]);
  assert.deepEqual(coupledLinkedColumns(link, [
    link, { ...plain, dataKey: "customer_name", originalDisplayName: "Customer Name" },
  ]), [{ dataKey: "customer_name", name: "Customer Name" }, { dataKey: "missing", name: "missing" }]);

  assert.deepEqual(fieldDetails(described(column({
    name: "Amount", origin: "fx", filter_category: "system", editability: "read_only", unique: true, rounded: true,
    fixed_currency: "EUR",
  }))), {
    editability: "read-only", fixedCurrency: "EUR", unique: true, rounded: true,
  });
  assert.equal(fieldDetails(described(column({ origin: "ledger", filter_category: "system", editability: "read_only", boolean_ledger: "all" }))).booleanLedger, "ALL");
  assert.deepEqual(fieldDetails(described(column({ name: "Customer_Link", origin: "link_copied", link_target: "Customers", link_mode: "copied" }))).link,
    { table: "Customers", mode: LinkMode.Copied });
  assert.equal(fieldDetails(described(column({ editability: "locked" }))).editability, "locked");
  assert.equal(fieldDetails(described(column({ origin: "script_overridable", editability: "auto_editable" }))).editability, "auto-editable");

  const ruleCases: [Partial<typeof noRules>, string][] = [
    [{ required: true }, tr("field-rule-required")],
    [{ required_by: ["City", "Country"] }, tr("field-rule-required-by", { columns: "City, Country" })],
    [{ min_length: 2, max_length: 8 }, tr("field-rule-length-between", { min: 2, max: 8 })],
    [{ min_length: 2 }, tr("field-rule-length-min", { min: 2 })],
    [{ max_length: 8 }, tr("field-rule-length-max", { max: 8 })],
    [{ has_pattern: true, pattern_description: "Product code" }, tr("field-rule-pattern", { description: "Product code" })],
    [{ has_pattern: true }, tr("field-rule-pattern-unnamed")],
    [{ allowed_values: ["A", "B", "C", "D", "E", "F"] }, tr("field-rule-allowed", { values: "A, B, C, D, E, F" })],
    [{ allowed_values: ["A", "B", "C", "D", "E", "F", "G", "H"] }, tr("field-rule-allowed-more", { values: "A, B, C, D, E, F", count: 2 })],
    [{ mask_pattern: "##" }, tr("field-rule-mask", { pattern: "##" })],
    [{ external_validation: true }, tr("field-rule-external")],
  ];
  for (const [rules, line] of ruleCases) {
    assert.deepEqual(validationRuleLines(described(column({ validation: { ...noRules, ...rules } }))), [line]);
  }
  assert.deepEqual(validationRuleLines(described(column())), []);

  const carryCases: [NonNullable<ColumnInfo["carry"]>, string][] = [
    [{ rule: "copy", source_column: null }, tr("field-carry-copy")],
    [{ rule: "copy", source_column: "Alias" }, tr("field-carry-copy-from", { source: "Alias" })],
    [{ rule: "increment", source_column: null }, tr("field-carry-increment")],
    [{ rule: "increment", source_column: "Alias" }, tr("field-carry-increment-from", { source: "Alias" })],
    [{ rule: "sticky" }, tr("field-carry-sticky")],
    [{ rule: "today" }, tr("field-carry-today")],
    [{ rule: "clear" }, tr("field-carry-clear")],
  ];
  for (const [carry, line] of carryCases) {
    assert.equal(carryRuleSummary(described(column({ carry }))), line);
  }
  assert.equal(carryRuleSummary(described(column())), null);
  // Live carry rules changed on the page win over the loaded description.
  assert.equal(carryRuleSummary(described(column({ carry: { rule: "sticky" } })), {
    defaults_changed: false,
    effective: [{ destination: { kind: "this" }, fields: { Name: { rule: "today" } } }],
  }), tr("field-carry-today"));
});

test("linked source formulas pass through for links, linked values, and script inputs", () => {
  const sourceScript = {
    table: "Products", column: "Selling_Price", script: "(money-mul base (decimal \"1.2\"))",
    readable_formula: "base × 1.2", formula_preview: "base × 1.2", description: "Retail price",
  };
  const expected = {
    table: "Products", column: "Selling_Price", script: sourceScript.script,
    readableFormula: "base × 1.2", description: "Retail price",
  };
  const link = described(column({
    name: "Product", origin: "link_lookup", filter_category: "links", link_target: "Products", link_mode: "lookup",
    link_display_script: sourceScript,
  }));
  assert.deepEqual(fieldDetails(link).linkDisplayScript, expected);

  const linked = described(column({
    name: "Unit_Price", origin: "linked_value", filter_category: "links", editability: "read_only",
    linked_value: { link_column: "Product", source_column: "Selling_Price", source_table: "Products", mode: "copied", source_script: sourceScript },
  }));
  assert.deepEqual(linkedFieldSource(linked)?.sourceScript, expected);

  const subtotalScript = {
    table: "Orders", column: "Subtotal", script: "(* price qty)",
    readable_formula: "price × qty", formula_preview: "price × qty", description: "",
  };
  const total = described(column({
    name: "Total", origin: "script_strict", filter_category: "formulas", editability: "read_only",
    script: {
      id: 1, script: "(+ Subtotal price)", readable_formula: "Subtotal + price", formula_preview: "Subtotal + price",
      description: "", client_evaluable: true, overridable: false,
      inputs: [
        { kind: "this_row", column: "Subtotal", source_script: subtotalScript },
        { kind: "linked_column", link_column: "Product", target_table: "Products", column: "Selling_Price", source_script: sourceScript },
      ],
    },
  }));
  const entries = scriptInputEntries(total);
  assert.equal(entries[0]?.columnKey, "Subtotal");
  assert.deepEqual(entries[0]?.sourceScript, {
    table: "Orders", column: "Subtotal", script: subtotalScript.script,
    readableFormula: "price × qty", description: "",
  });
  assert.deepEqual(entries[1]?.sourceScript, expected);
});

test("ledger sources, targets, summary preview, and formula ledger inputs pass through", () => {
  const prijemFormula = {
    table: "Prijem", column: "Spolu", script: "(money-mul Cena Pocet_MJ)",
    readable_formula: "Cena × Pocet_MJ", formula_preview: "Cena × Pocet_MJ", description: "",
  };
  const hodnota = described(column({
    name: "Hodnota", declared_type: "money", origin: "ledger", filter_category: "system",
    editability: "read_only", quantity_ledger: true, fixed_currency: "EUR",
    ledger_sources: [
      { operation: "add", table: "Prijem", column: "Spolu", link_column: "Karta", source_script: prijemFormula },
      { operation: "sub", table: "Vydaj", column: "Spolu", link_column: "Karta" },
    ],
  }));
  assert.deepEqual(fieldSummaryInfo(hodnota), {
    kind: "ledger",
    kindText: tr("field-summary-ledger"),
    formulaPreview: "+ Prijem.Spolu, − Vydaj.Spolu",
  });
  const details = fieldDetails(hodnota);
  assert.equal(details.ledgerSources?.length, 2);
  assert.deepEqual(details.ledgerSources?.[0], {
    operation: "add", table: "Prijem", column: "Spolu", linkColumn: "Karta",
    sourceScript: { table: "Prijem", column: "Spolu", script: prijemFormula.script, readableFormula: "Cena × Pocet_MJ", description: "" },
  });

  const prijemSpolu = described(column({
    name: "Spolu", declared_type: "money",
    ledger_targets: [
      { operation: "add", target_table: "Skladova_karta", target_column: "Hodnota", link_column: "Karta" },
    ],
  }));
  assert.deepEqual(fieldDetails(prijemSpolu).ledgerTargets, [
    { operation: "add", targetTable: "Skladova_karta", targetColumn: "Hodnota", linkColumn: "Karta" },
  ]);

  const nakupna = described(column({
    name: "Nakupna_cena", origin: "script_strict", filter_category: "formulas", editability: "read_only",
    script: {
      id: 2, script: "(/ Prijem_hodnota Prijem_pocet_MJ)", readable_formula: "Prijem_hodnota / Prijem_pocet_MJ",
      formula_preview: "Prijem_hodnota / Prijem_pocet_MJ", description: "", client_evaluable: true, overridable: false,
      inputs: [
        {
          kind: "this_row", column: "Prijem_hodnota", source_script: null,
          source_ledger: [{ operation: "add", table: "Prijem", column: "Spolu", link_column: "Karta", source_script: prijemFormula }],
        },
      ],
    },
  }));
  assert.equal(scriptInputEntries(nakupna)[0]?.sourceLedger?.[0]?.table, "Prijem");
  assert.equal(scriptInputEntries(nakupna)[0]?.sourceLedger?.[0]?.sourceScript?.readableFormula, "Cena × Pocet_MJ");
});
