import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../test/loadSource.ts";
import { LinkMode } from "../linkMode.ts";
import { ScriptEnforcement } from "../scriptEnforcement.ts";
import type { FieldDefinition } from "./state.ts";
import type { CarryRule } from "./carryMappings.ts";
import type { FieldFilterCategory, FieldOriginKind } from "./fieldInfo.ts";
import type { FormScriptDependency, FormTableScript } from "./scripts.ts";
import type { FieldValidation } from "./validation.ts";

const {
  classifyFieldOrigin, fieldTagInfo, fieldSummaryInfo, formulaPreview, fieldFilterCategory,
  linkedFieldSource, scriptInputEntries, downstreamScriptTargets, coupledLinkedColumns,
  validationRuleLines, carryRuleSummary,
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
    id: 1, targetColumn: "Name", targetColumnType: "text", script: "value", description: "",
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
    id: 1, targetColumn: "Name", targetColumnType: "text", script: "quantity *\n price", description: "",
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
  id: 1, targetColumn: "Total", targetColumnType: "text", script: "value", description: "",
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
  assert.deepEqual(downstreamScriptTargets("Customer_Link", "Orders", scripts), ["Direct", "Linked"]);
});

test("coupled linked columns return original display names for the requested link", () => {
  assert.deepEqual(coupledLinkedColumns("Customer_Link", [
    plain,
    { ...plain, dataKey: "customer_name", originalDisplayName: "Customer Name", linkedValue: customerSource },
    { ...plain, dataKey: "customer_code", originalDisplayName: "Customer Code", linkedValue: { ...customerSource, sourceColumn: "Code" } },
    { ...plain, linkedValue: { ...customerSource, linkColumn: "Supplier_Link" } },
  ]), ["Customer Name", "Customer Code"]);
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
    assert.deepEqual(validationRuleLines({ ...validation, ...rule }), [line]);
  }
  assert.deepEqual(validationRuleLines(), []);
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
    assert.equal(carryRuleSummary("Name", {
      defaults_changed: false,
      effective: [{ destination: { kind: "this" }, fields: { Name: rule } }],
    }), line);
  }
  assert.equal(carryRuleSummary("Name"), null);
  assert.equal(carryRuleSummary("Name", {
    defaults_changed: false,
    effective: [
      { destination: { kind: "this" }, fields: { Alias: { rule: "sticky" } } },
      { destination: { kind: "parent", link_column: "Customer_Link" }, fields: { Name: { rule: "clear" } } },
    ],
  }), null);
});
