import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../test/loadSource.ts";
import { LinkMode } from "../linkMode.ts";
import { ScriptEnforcement } from "../scriptEnforcement.ts";
import type { ColumnInfo, ScriptInputKind } from "../../api/tauri.ts";
import type { FieldDefinition } from "./state.ts";
import type { CarryRule } from "./carryMappings.ts";
import type { FieldFilterCategory, FieldOriginKind } from "./fieldInfo.ts";
import type { FormScriptDependency, FormTableScript } from "./scripts.ts";
import type { FieldValidation } from "./validation.ts";

const {
  classifyFieldOrigin, fieldTagInfo, fieldSummaryInfo, formulaPreview, fieldFilterCategory,
  linkedFieldSource, scriptInputEntries, downstreamScriptTargets, coupledLinkedColumns,
  validationRuleLines, carryRuleSummary, fieldDetails,
} = loadSource("lib/forms/fieldInfo") as typeof import("./fieldInfo.ts");
const { AggregateOperation, LedgerEffectOperation } = loadSource("lib/protocolEnums") as typeof import("../protocolEnums.ts");
const { translate: tr } = loadSource("i18n") as typeof import("../../i18n/index.ts");

const plain: FieldDefinition = {
  dataKey: "Name", originalDisplayName: "Name", displayName: "Name", dataType: "text",
  isLink: false, isComputed: false,
};

test("lookup and copied links have distinct tags and only stale copies warn", () => {
  const lookup = { ...plain, isLink: true, linkTargetTable: "Customers", linkMode: LinkMode.Lookup };
  const copied = { ...lookup, linkMode: LinkMode.Copied };
  assert.equal(classifyFieldOrigin(lookup), "link-lookup");
  assert.equal(classifyFieldOrigin(copied), "link-copied");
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
});

test("linked value tags identify the link, source and known mode", () => {
  const linked = { linkColumn: "Customer_Link", sourceTable: "Customers", sourceColumn: "Name" };
  const cases: [FieldDefinition, string][] = [
    [{ ...plain, linkedValue: { ...linked, mode: LinkMode.Lookup } }, "field-tag-from-lookup-title"],
    [{ ...plain, linkedValue: { ...linked, mode: LinkMode.Copied } }, "field-tag-from-copied-title"],
    [{ ...plain, linkedValue: linked }, "field-tag-from-title"],
    [{ ...plain, dataKey: "__link_display_Customer_Link_0", originalDisplayName: "Customers.Name" }, "field-tag-from-title"],
  ];
  for (const [field, titleKey] of cases) {
    assert.equal(classifyFieldOrigin(field), "linked-value");
    assert.deepEqual(fieldTagInfo(field), {
      kind: "linked-value", label: tr("field-tag-from", { link: "Customer_Link" }),
      title: tr(titleKey, { link: "Customer_Link", source: "Customers.Name" }), tone: "muted",
    });
  }
});

test("script tags distinguish server evaluation and disappear after an override", () => {
  const script: FormTableScript = {
    id: 1, targetColumn: "Name", targetColumnType: "text", script: "value", description: "", displayEquation: "",
    dependencies: [], clientEvaluable: true, enforcement: ScriptEnforcement.Strict,
  };
  const client = { ...plain, isComputed: true, script };
  const server = { ...plain, script: { ...script, clientEvaluable: false } };
  const overridable = { ...plain, script: { ...script, enforcement: ScriptEnforcement.Overridable } };

  assert.equal(classifyFieldOrigin(client), "script-strict");
  assert.equal(classifyFieldOrigin(server), "script-strict");
  assert.deepEqual(fieldTagInfo(client), {
    kind: "script-strict", label: tr("field-tag-formula"),
    title: tr("field-tag-formula-title", { script: "value" }), tone: "muted",
  });
  assert.deepEqual(fieldTagInfo(server), {
    kind: "script-strict", label: tr("field-tag-formula"),
    title: tr("field-tag-formula-server-title", { script: "value" }), tone: "muted",
  });
  assert.equal(classifyFieldOrigin(overridable), "script-overridable");
  assert.deepEqual(fieldTagInfo(overridable), {
    kind: "script-overridable", label: tr("field-tag-auto-editable"),
    title: tr("field-tag-auto-editable-title", { script: "value" }), tone: "muted",
  });
  assert.equal(fieldTagInfo(overridable, { overridden: true }), null);
});

test("ledger, FX, child references and read-only columns have tags while editable columns do not", () => {
  const cases: [Partial<FieldDefinition>, FieldOriginKind, string, string][] = [
    [{ quantityLedger: true }, "ledger", "field-tag-ledger", tr("field-tag-ledger-title")],
    [{ booleanLedger: 2 }, "ledger", "field-tag-ledger", tr("field-tag-ledger-title")],
    [{ fixedCurrency: "EUR" }, "fx", "field-tag-fx", tr("field-tag-fx-title")],
    [{ childReference: { table: "Items", column: "Order", profile: "sales" } }, "child-reference", "field-tag-children", tr("field-tag-children-title", { table: "Items" })],
    [{ isComputed: true }, "readonly", "field-tag-readonly", tr("field-tag-readonly-title")],
  ];
  for (const [overrides, kind, labelKey, title] of cases) {
    const field = { ...plain, ...overrides };
    assert.equal(classifyFieldOrigin(field), kind);
    assert.deepEqual(fieldTagInfo(field), { kind, label: tr(labelKey), title, tone: "muted" });
  }
  assert.equal(classifyFieldOrigin(plain), "plain");
  assert.equal(fieldTagInfo(plain), null);
});

test("formula previews collapse whitespace and preserve short scripts", () => {
  assert.equal(formulaPreview("  quantity\t *\n price  "), "quantity * price");
  assert.equal(formulaPreview("quantity * price"), "quantity * price");
});

test("long formula previews end at a nearby word boundary within 64 characters", () => {
  const completeWords = "quantity * price + shipping + handling + tax + surcharge";
  const preview = formulaPreview(`${completeWords} - loyalty_discount`);
  assert.equal(preview, `${completeWords} -…`);
  assert.ok(preview.length <= 64);
});

test("link summaries describe lookup freshness and saved copy versions", () => {
  const table = "Customers";
  const lookup = { ...plain, isLink: true, linkTargetTable: table, linkMode: LinkMode.Lookup };
  const copied = { ...lookup, linkMode: LinkMode.Copied };
  assert.deepEqual(fieldSummaryInfo(lookup), {
    kind: "link-lookup", kindText: tr("field-summary-lookup", { table }),
    note: tr("field-summary-lookup-note"), noteTone: "muted",
  });
  assert.deepEqual(fieldSummaryInfo(copied), {
    kind: "link-copied", kindText: tr("field-summary-copied", { table }),
    note: tr("field-summary-copied-note"), noteTone: "muted",
  });
  const resolvedLink = { id: 1, status: "resolved", saved: { version: 3, data: {}, row_display_values: [] } };
  const versioned = {
    kind: "link-copied", kindText: tr("field-summary-copied-version", { table, version: "3" }),
    note: tr("field-summary-copied-note"), noteTone: "muted",
  };
  assert.deepEqual(fieldSummaryInfo(copied, { resolvedLink }), versioned);
  assert.deepEqual(fieldSummaryInfo(copied, { resolvedLink, hasNewerLink: true }), {
    ...versioned, note: tr("field-summary-newer-version"), noteTone: "warning",
  });
});

test("linked value summaries identify the source and propagate newer-version warnings", () => {
  const cases: [LinkMode | undefined, string][] = [
    [LinkMode.Lookup, "field-summary-from-lookup"],
    [LinkMode.Copied, "field-summary-from-copied"],
    [undefined, "field-summary-from"],
  ];
  for (const [mode, key] of cases) {
    const field = {
      ...plain, linkedValue: { linkColumn: "Customer_Link", sourceTable: "Customers", sourceColumn: "Name", mode },
    };
    const summary = {
      kind: "linked-value",
      kindText: tr(key, { link: "Customer_Link", source: "Customers.Name" }),
      typeText: "text",
    };
    assert.deepEqual(fieldSummaryInfo(field), summary);
    assert.deepEqual(fieldSummaryInfo(field, { hasNewerLink: true }), {
      ...summary, note: tr("field-summary-newer-version"), noteTone: "warning",
    });
  }
});

test("formula summaries distinguish evaluation and show the expected value after an override", () => {
  const script: FormTableScript = {
    id: 1, targetColumn: "Name", targetColumnType: "text", script: "quantity *\n price", description: "", displayEquation: "",
    dependencies: [], clientEvaluable: true, enforcement: ScriptEnforcement.Strict,
  };
  const formula = { typeText: "text", formulaPreview: "quantity * price" };
  assert.deepEqual(fieldSummaryInfo({ ...plain, script }), {
    kind: "script-strict", kindText: tr("field-summary-formula-locked"), ...formula,
  });
  assert.deepEqual(fieldSummaryInfo({ ...plain, script: { ...script, clientEvaluable: false } }), {
    kind: "script-strict", kindText: tr("field-summary-formula-server"), ...formula,
  });
  const overridable = { ...plain, script: { ...script, enforcement: ScriptEnforcement.Overridable } };
  const auto = { kind: "script-overridable", kindText: tr("field-summary-auto-editable"), ...formula };
  assert.deepEqual(fieldSummaryInfo(overridable), auto);
  assert.deepEqual(fieldSummaryInfo(overridable, { override: { expected: "9.50", actual: "10.00" } }), {
    ...auto, note: tr("field-summary-overridden", { expected: "9.50" }), noteTone: "warning",
  });
});

test("plain column summaries show validation and give locks priority", () => {
  const plainSummary = { kind: "plain", kindText: "text" };
  const validation: FieldValidation = { data_key: plain.dataKey, required: false, locked: false };
  assert.deepEqual(fieldSummaryInfo(plain), plainSummary);
  assert.deepEqual(fieldSummaryInfo(plain, { validation: { ...validation, required: true } }), {
    ...plainSummary, note: tr("field-summary-required"), noteTone: "muted",
  });
  const rules: Partial<FieldValidation>[] = [
    { limits: { min: 1, max: 20, count_mode: 1 } },
    { pattern: { rules: [] } },
    { allowed_values: { values: ["A"], allow_empty: false, case_insensitive: false } },
    { mask: { pattern: "##", input_char: "#" } },
    { external_validation_enabled: true },
  ];
  for (const rule of rules) {
    assert.deepEqual(fieldSummaryInfo(plain, { validation: { ...validation, ...rule } }), {
      ...plainSummary, note: tr("field-summary-validated"), noteTone: "muted",
    });
  }
  const requiredAndValidated = { ...validation, required: true, external_validation_enabled: true };
  assert.deepEqual(fieldSummaryInfo(plain, { validation: requiredAndValidated }), {
    ...plainSummary, note: tr("field-summary-required-validated"), noteTone: "muted",
  });
  const locked = { ...plainSummary, note: tr("field-summary-locked"), noteTone: "muted" };
  assert.deepEqual(fieldSummaryInfo(plain, { validation: requiredAndValidated, filterLocked: true }), locked);
  assert.deepEqual(fieldSummaryInfo(plain, { validation: { ...requiredAndValidated, locked: true } }), locked);
});

test("child references, ledger, FX and read-only columns have distinct summaries", () => {
  assert.deepEqual(fieldSummaryInfo({
    ...plain, childReference: { table: "Items", column: "Order", profile: "sales" },
  }), { kind: "child-reference", kindText: tr("field-summary-children", { table: "Items" }) });
  assert.deepEqual(fieldSummaryInfo({ ...plain, quantityLedger: true }), {
    kind: "ledger", kindText: tr("field-summary-ledger"), typeText: "text",
  });
  assert.deepEqual(fieldSummaryInfo({ ...plain, fixedCurrency: "EUR" }), {
    kind: "fx", kindText: tr("field-summary-fx"), typeText: "text",
  });
  assert.deepEqual(fieldSummaryInfo({ ...plain, isComputed: true }), {
    kind: "readonly", kindText: tr("field-summary-readonly"), typeText: "text",
  });
});

const customerSource = {
  linkColumn: "Customer_Link", sourceTable: "Customers", sourceColumn: "Name", mode: LinkMode.Copied,
};

const strictScript: FormTableScript = {
  id: 1, targetColumn: "Total", targetColumnType: "text", script: "value", description: "", displayEquation: "",
  dependencies: [], clientEvaluable: true, enforcement: ScriptEnforcement.Strict,
};

test("column filters group all field origins", () => {
  const cases: [Partial<FieldDefinition>, FieldFilterCategory][] = [
    [{}, "editable"],
    [{ isLink: true, linkMode: LinkMode.Lookup }, "links"],
    [{ isLink: true, linkMode: LinkMode.Copied }, "links"],
    [{ linkedValue: customerSource }, "links"],
    [{ script: strictScript }, "formulas"],
    [{ script: { ...strictScript, enforcement: ScriptEnforcement.Overridable } }, "formulas"],
    [{ childReference: { table: "Items", column: "Order", profile: "sales" } }, "system"],
    [{ quantityLedger: true }, "system"],
    [{ fixedCurrency: "EUR" }, "system"],
    [{ isComputed: true }, "system"],
  ];
  for (const [overrides, category] of cases) {
    assert.equal(fieldFilterCategory({ ...plain, ...overrides }), category);
  }
});

test("linked field sources come from metadata or synthetic link display fields", () => {
  const source = { linkColumn: "Customer_Link", source: "Customers.Name" };
  assert.deepEqual(linkedFieldSource({ ...plain, linkedValue: customerSource }), { ...source, mode: LinkMode.Copied });
  assert.deepEqual(linkedFieldSource({
    ...plain, dataKey: "__link_display_Customer_Link_0", originalDisplayName: "Customers.Name",
  }), source);
  assert.equal(linkedFieldSource(plain), null);
});

const selfAccess: FormScriptDependency = {
  targetTable: "Orders", linkColumn: "", nameInScript: "self",
  kind: { kind: "columnAccess", column: "Customer_Link" },
};
const linkedAccess: FormScriptDependency = {
  targetTable: "Customers", linkColumn: "Customer_Link", nameInScript: "customer",
  kind: { kind: "columnAccess", column: "Name" },
};

test("script inputs show current values, readable operations and modification flags", () => {
  const dependencies: FormScriptDependency[] = [
    { ...selfAccess, kind: { kind: "columnAccess", column: "Quantity" } },
    linkedAccess,
    { ...selfAccess, kind: { kind: "relatedAggregate", operation: AggregateOperation.Sum, viaTable: "Items", column: "Amount" } },
    { ...selfAccess, kind: { kind: "relatedAggregate", operation: AggregateOperation.CountRows, viaTable: "Items" } },
  ];
  for (const operation of [LedgerEffectOperation.Add, LedgerEffectOperation.Subtract, LedgerEffectOperation.Boolean]) {
    dependencies.push({ ...linkedAccess, kind: { kind: "quantityEffect", operation, column: "Balance" } });
  }
  assert.deepEqual(scriptInputEntries({ ...plain, script: { ...strictScript, dependencies } }, {
    valuesByKey: { Quantity: "12", Customer_Link: "42" },
    linkDisplayByKey: { Customer_Link: "Acme" },
    modifiedKeys: new Set(["Quantity"]),
  }), [
    { label: "Quantity", source: tr("field-inspector-this-row"), value: "12", modified: true },
    { label: "Customer_Link → Customers.Name", source: "Customers", value: "Acme", modified: false },
    { label: "sum(Items.Amount)", source: "Items" },
    { label: "count_rows(Items)", source: "Items" },
    { label: "add(Customers.Balance)", source: "Customers" },
    { label: "subtract(Customers.Balance)", source: "Customers" },
    { label: "boolean(Customers.Balance)", source: "Customers" },
  ]);
});

test("downstream targets include direct and linked access, excluding self and duplicates", () => {
  const scripts: FormTableScript[] = [
    { ...strictScript, targetColumn: "Direct", dependencies: [selfAccess] },
    { ...strictScript, targetColumn: "Linked", dependencies: [linkedAccess] },
    { ...strictScript, targetColumn: "Direct", dependencies: [linkedAccess] },
    { ...strictScript, targetColumn: "Customer_Link", dependencies: [selfAccess] },
    { ...strictScript, targetColumn: "OtherTable", dependencies: [{ ...selfAccess, targetTable: "Customers" }] },
  ];
  assert.deepEqual(downstreamScriptTargets({ ...plain, dataKey: "Customer_Link" }, "Orders", scripts), ["Direct", "Linked"]);
});

test("coupled linked columns return original display names for the requested link", () => {
  assert.deepEqual(coupledLinkedColumns({ ...plain, dataKey: "Customer_Link" }, [
    plain,
    { ...plain, dataKey: "customer_name", originalDisplayName: "Customer Name", linkedValue: customerSource },
    { ...plain, dataKey: "customer_code", originalDisplayName: "Customer Code", linkedValue: { ...customerSource, sourceColumn: "Code" } },
    { ...plain, linkedValue: { ...customerSource, linkColumn: "Supplier_Link" } },
  ]), [{ dataKey: "customer_name", name: "Customer Name" }, { dataKey: "customer_code", name: "Customer Code" }]);
});

test("validation rules describe required fields, limits, formats and allowed values", () => {
  const validation: FieldValidation = { data_key: plain.dataKey, required: false, locked: false };
  const allowed = { values: ["A", "B", "C", "D", "E", "F"], allow_empty: false, case_insensitive: false };
  const cases: [Partial<FieldValidation>, string][] = [
    [{ required: true }, tr("field-rule-required")],
    [{ required_by: ["City", "Country"] }, tr("field-rule-required-by", { columns: "City, Country" })],
    [{ limits: { min: 2, max: 8, count_mode: 1 } }, tr("field-rule-length-between", { min: 2, max: 8 })],
    [{ limits: { min: 2, max: 0, count_mode: 1 } }, tr("field-rule-length-min", { min: 2 })],
    [{ limits: { min: 0, max: 8, count_mode: 1 } }, tr("field-rule-length-max", { max: 8 })],
    [{ pattern: { description: "Product code", rules: [] } }, tr("field-rule-pattern", { description: "Product code" })],
    [{ pattern: { rules: [{ constraint: { kind: 1, exact: "A" } }] } }, tr("field-rule-pattern-unnamed")],
    [{ allowed_values: allowed }, tr("field-rule-allowed", { values: "A, B, C, D, E, F" })],
    [{ allowed_values: { ...allowed, values: [...allowed.values, "G", "H"] } },
      tr("field-rule-allowed-more", { values: "A, B, C, D, E, F", count: 2 })],
    [{ mask: { pattern: "##", input_char: "#" } }, tr("field-rule-mask", { pattern: "##" })],
    [{ external_validation_enabled: true }, tr("field-rule-external")],
  ];
  for (const [rule, line] of cases) {
    assert.deepEqual(validationRuleLines(plain, { ...validation, ...rule }), [line]);
  }
  assert.deepEqual(validationRuleLines(plain), []);
});

test("carry summaries describe each rule for the current table", () => {
  const cases: [CarryRule, string][] = [
    [{ rule: "copy", source: "Name" }, tr("field-carry-copy")],
    [{ rule: "copy", source: "Alias" }, tr("field-carry-copy-from", { source: "Alias" })],
    [{ rule: "increment", source: "Name" }, tr("field-carry-increment")],
    [{ rule: "increment", source: "Alias" }, tr("field-carry-increment-from", { source: "Alias" })],
    [{ rule: "sticky" }, tr("field-carry-sticky")],
    [{ rule: "today" }, tr("field-carry-today")],
    [{ rule: "clear" }, tr("field-carry-clear")],
  ];
  for (const [rule, line] of cases) {
    assert.equal(carryRuleSummary(plain, {
      defaults_changed: false,
      effective: [{ destination: { kind: "this" }, fields: { Name: rule } }],
    }), line);
  }
  assert.equal(carryRuleSummary(plain), null);
  assert.equal(carryRuleSummary(plain, {
    defaults_changed: false,
    effective: [
      { destination: { kind: "this" }, fields: { Alias: { rule: "sticky" } } },
      { destination: { kind: "parent", link_column: "Customer_Link" }, fields: { Name: { rule: "clear" } } },
    ],
  }), null);
});

// A column as `komp_app::field_info::ColumnInfo` serializes it: snake_case, with `null` for absent values.
function column(overrides: Partial<ColumnInfo> = {}): ColumnInfo {
  return {
    name: "Name", declared_type: "text", storage_type: "TEXT", origin: "plain", filter_category: "editable",
    editability: "editable", link_target: null, link_mode: null, coupled_linked_columns: [], linked_value: null,
    script: null, used_by: [], child_reference: null, unique: false, rounded: false, quantity_ledger: false,
    boolean_ledger: null, fixed_currency: null, conversion_inputs: [], validation: null, carry: null,
    ...overrides,
  };
}

function described(info: ColumnInfo, overrides: Partial<FieldDefinition> = {}): FieldDefinition {
  return { ...plain, dataKey: info.name, originalDisplayName: info.name, displayName: info.name, ...overrides, columnInfo: info };
}

const noRules = {
  required: false, required_by: [], locked: false, min_length: null, max_length: null, has_pattern: false,
  pattern_description: null, allowed_values: [], mask_pattern: null, external_validation: false,
};

test("column info decides the origin and filter group without re-classifying the field", () => {
  // The field itself says nothing; only the column info knows what the column is.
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
  // Legacy hints on the field are ignored once the column info is there.
  assert.equal(classifyFieldOrigin(described(column(), { quantityLedger: true, fixedCurrency: "EUR" })), "plain");
  // A field the page itself made read-only keeps its own classification.
  assert.equal(classifyFieldOrigin(described(column(), { isComputed: true })), "readonly");
});

test("column info tags name the link target, linked source and script", () => {
  const lookup = described(column({ name: "Customer_Link", origin: "link_copied", link_target: "Customers", link_mode: "copied" }));
  assert.deepEqual(fieldTagInfo(lookup, { stale: true }), {
    kind: "link-copied", label: tr("field-tag-copied"),
    title: tr("field-tag-copied-stale-title", { table: "Customers" }), tone: "warning",
  });
  const linkedValue = (mode: "lookup" | "copied" | null, sourceTable: string | null = "Customers") => described(column({
    name: "customer_name", origin: "linked_value", filter_category: "links", editability: "read_only",
    linked_value: { link_column: "Customer_Link", source_column: "Name", source_table: sourceTable, mode },
  }));
  const cases: [FieldDefinition, string, string][] = [
    [linkedValue("lookup"), "field-tag-from-lookup-title", "Customers.Name"],
    [linkedValue("copied"), "field-tag-from-copied-title", "Customers.Name"],
    [linkedValue(null), "field-tag-from-title", "Customers.Name"],
    [linkedValue("lookup", null), "field-tag-from-lookup-title", "Name"],
  ];
  for (const [field, titleKey, source] of cases) {
    assert.deepEqual(fieldTagInfo(field), {
      kind: "linked-value", label: tr("field-tag-from", { link: "Customer_Link" }),
      title: tr(titleKey, { link: "Customer_Link", source }), tone: "muted",
    });
  }
  assert.deepEqual(linkedFieldSource(linkedValue(null)), { linkColumn: "Customer_Link", source: "Customers.Name" });
  assert.deepEqual(linkedFieldSource(linkedValue("copied")), { linkColumn: "Customer_Link", source: "Customers.Name", mode: LinkMode.Copied });
  assert.equal(linkedFieldSource(lookup), null);

  const script = {
    id: 3, script: "(* price\n quantity)", readable_formula: "price * quantity", formula_preview: "price * quantity", description: "Line total",
    client_evaluable: false, overridable: false, inputs: [],
  };
  const total = described(column({ name: "Total", origin: "script_strict", filter_category: "formulas", editability: "read_only", script }));
  assert.deepEqual(fieldTagInfo(total), {
    kind: "script-strict", label: tr("field-tag-formula"),
    title: tr("field-tag-formula-server-title", { script: script.script }), tone: "muted",
  });
  // The readable formula wins over the author's description.
  assert.deepEqual(fieldSummaryInfo(total), {
    kind: "script-strict", kindText: tr("field-summary-formula-server"), typeText: "text", formulaPreview: "price * quantity",
  });
  assert.equal(fieldDetails(total).script?.readableFormula, "price * quantity");
  const children = described(column({
    name: "Lines", origin: "child_reference", filter_category: "system", editability: "read_only",
    child_reference: { profile: "sales", table: "Items", link_column: "Order" },
  }));
  assert.deepEqual(fieldSummaryInfo(children), { kind: "child-reference", kindText: tr("field-summary-children", { table: "Items" }) });
  assert.equal(fieldDetails(children).childReferencePath, "Items.Order");
});

test("formula summaries show the readable formula, else the description, else the columns used", () => {
  const script = {
    id: 4, script: "(+ (* price quantity) shipping)", readable_formula: "price * quantity + shipping",
    formula_preview: "price * quantity + shipping", description: "  Order\n total  ", client_evaluable: true, overridable: false,
    inputs: [
      { kind: "this_row", column: "price" },
      { kind: "this_row", column: "quantity" },
      { kind: "this_row", column: "price" },
      { kind: "linked_column", link_column: "Customer_Link", target_table: "Customers", column: "Discount" },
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
});

test("formula summaries without column info never cut a raw script short", () => {
  const long = `(+ ${Array.from({ length: 20 }, (_, i) => `(* price_${i} quantity)`).join(" ")})`;
  const dependencies: FormScriptDependency[] = [
    { targetTable: "Orders", linkColumn: "", nameInScript: "price", kind: { kind: "columnAccess", column: "price" } },
    { targetTable: "Customers", linkColumn: "Customer_Link", nameInScript: "customer", kind: { kind: "columnAccess", column: "Name" } },
    { targetTable: "Orders", linkColumn: "", nameInScript: "price", kind: { kind: "columnAccess", column: "price" } },
  ];
  const script = { ...strictScript, script: long, dependencies };
  const base = { kind: "script-strict", kindText: tr("field-summary-formula-locked"), typeText: "text" };
  assert.deepEqual(fieldSummaryInfo({ ...plain, script }), {
    ...base, descriptionText: tr("field-summary-uses", { inputs: "price, Customers.Name" }),
  });
  assert.deepEqual(fieldSummaryInfo({ ...plain, script: { ...script, description: "Grand total" } }), { ...base, descriptionText: "Grand total" });
  // A stored display equation that fits on one line wins over the description.
  assert.deepEqual(fieldSummaryInfo({ ...plain, script: { ...script, description: "Grand total", displayEquation: "price * quantity" } }), {
    ...base, formulaPreview: "price * quantity",
  });
  assert.equal(fieldDetails({ ...plain, script: { ...script, displayEquation: "price * quantity" } }).script?.readableFormula, "price * quantity");
});

test("column info summaries read validation from the column's rules", () => {
  const summary = { kind: "plain", kindText: "text" };
  const field = (rules: Partial<typeof noRules>) => described(column({ validation: { ...noRules, ...rules } }));
  assert.deepEqual(fieldSummaryInfo(field({ required: true })), { ...summary, note: tr("field-summary-required"), noteTone: "muted" });
  assert.deepEqual(fieldSummaryInfo(field({ max_length: 8 })), { ...summary, note: tr("field-summary-validated"), noteTone: "muted" });
  assert.deepEqual(fieldSummaryInfo(field({ required: true, external_validation: true })), {
    ...summary, note: tr("field-summary-required-validated"), noteTone: "muted",
  });
  assert.deepEqual(fieldSummaryInfo(field({ locked: true })), { ...summary, note: tr("field-summary-locked"), noteTone: "muted" });
  // The column info wins over validations handed to the summary.
  assert.deepEqual(fieldSummaryInfo(described(column()), { validation: { data_key: "Name", required: true, locked: false } }), summary);
});

test("column info script inputs show current values and the operations komp_app names", () => {
  const field = described(column({
    name: "Total", origin: "script_strict", filter_category: "formulas", editability: "read_only",
    script: {
      id: 1, script: "value", readable_formula: "value", formula_preview: "value", description: "", client_evaluable: true, overridable: false,
      inputs: [
        { kind: "this_row", column: "Quantity" },
        { kind: "linked_column", link_column: "Customer_Link", target_table: "Customers", column: "Name" },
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
    { label: "Quantity", source: tr("field-inspector-this-row"), value: "12", modified: true },
    { label: "Customer_Link → Customers.Name", source: "Customers", value: "Acme", modified: false },
    { label: "sum(Items.Amount)", source: "Items" },
    { label: "count_rows(Items)", source: "Items" },
    { label: "add(Customers.Balance)", source: "Customers" },
    { label: "subtract(Customers.Balance)", source: "Customers" },
    { label: "boolean(Customers.Balance)", source: "Customers" },
  ]);
  assert.deepEqual(scriptInputEntries(described(column())), []);
});

test("column info lists the columns a field feeds and the columns a link fills", () => {
  // The scripts handed in would say otherwise; the column info's `used_by` wins.
  const scripts: FormTableScript[] = [{ ...strictScript, targetColumn: "Other", dependencies: [selfAccess] }];
  const link = described(column({
    name: "Customer_Link", origin: "link_lookup", filter_category: "links", link_target: "Customers", link_mode: "lookup",
    used_by: ["Direct", "Linked"], coupled_linked_columns: ["customer_name", "missing"],
  }));
  assert.deepEqual(downstreamScriptTargets(link, "Orders", scripts), ["Direct", "Linked"]);
  assert.deepEqual(coupledLinkedColumns(link, [
    link, { ...plain, dataKey: "customer_name", originalDisplayName: "Customer Name" },
  ]), [{ dataKey: "customer_name", name: "Customer Name" }, { dataKey: "missing", name: "missing" }]);
});

test("column info details give the inspector editability, ledgers and conversions", () => {
  assert.deepEqual(fieldDetails(described(column({
    name: "Amount", origin: "fx", filter_category: "system", editability: "read_only", unique: true, rounded: true,
    fixed_currency: "EUR", conversion_inputs: ["Date", "Currency"],
  }))), {
    editability: "read-only", fixedCurrency: "EUR", conversionInputs: ["Date", "Currency"], unique: true, rounded: true,
  });
  assert.deepEqual(fieldDetails(described(column({ origin: "ledger", filter_category: "system", editability: "read_only", boolean_ledger: "all" }))).booleanLedger, "ALL");
  assert.deepEqual(fieldDetails(described(column({ name: "Customer_Link", origin: "link_copied", link_target: "Customers", link_mode: "copied" }))).link,
    { table: "Customers", mode: LinkMode.Copied });
  assert.equal(fieldDetails(described(column({ editability: "locked" }))).editability, "locked");
  assert.equal(fieldDetails(described(column({ origin: "script_overridable", editability: "auto_editable" }))).editability, "auto-editable");
});

test("column info validation rules come out one sentence each", () => {
  const cases: [Partial<typeof noRules>, string][] = [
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
  for (const [rules, line] of cases) {
    assert.deepEqual(validationRuleLines(described(column({ validation: { ...noRules, ...rules } }))), [line]);
  }
  // No rules in the column info means none, whatever validation is handed in.
  assert.deepEqual(validationRuleLines(described(column()), { data_key: "Name", required: true, locked: false }), []);
});

test("column info carry rules describe each rule when the page has no live rules", () => {
  const cases: [NonNullable<ColumnInfo["carry"]>, string][] = [
    [{ rule: "copy", source_column: null }, tr("field-carry-copy")],
    [{ rule: "copy", source_column: "Alias" }, tr("field-carry-copy-from", { source: "Alias" })],
    [{ rule: "increment", source_column: null }, tr("field-carry-increment")],
    [{ rule: "increment", source_column: "Alias" }, tr("field-carry-increment-from", { source: "Alias" })],
    [{ rule: "sticky" }, tr("field-carry-sticky")],
    [{ rule: "today" }, tr("field-carry-today")],
    [{ rule: "clear" }, tr("field-carry-clear")],
  ];
  for (const [carry, line] of cases) {
    assert.equal(carryRuleSummary(described(column({ carry }))), line);
  }
  assert.equal(carryRuleSummary(described(column())), null);
  // Rules the user changed while the table is open win over the loaded description.
  assert.equal(carryRuleSummary(described(column({ carry: { rule: "sticky" } })), {
    defaults_changed: false,
    effective: [{ destination: { kind: "this" }, fields: { Name: { rule: "today" } } }],
  }), tr("field-carry-today"));
});
