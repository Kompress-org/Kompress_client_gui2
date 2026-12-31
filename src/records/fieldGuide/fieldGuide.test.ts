import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { type TestContext } from "node:test";
import { createElement, type ComponentProps, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { ColumnInfo, ColumnValidationRules } from "../../tables/api.ts";
import type { FieldView } from "../lib/recordEditorHelpers.ts";
import type { FieldDefinition } from "../lib/state.ts";

const { translate: tr } = loadSource("i18n") as typeof import("../../i18n/index.ts");
const { createEmptyFormState } = loadSource("records/lib/state") as typeof import("../lib/state.ts");
const { dataMenuLayout } = loadSource("records/lib/dataMenu") as typeof import("../lib/dataMenu.ts");
const { fieldGuide, fieldGuides, guideMatches } = loadSource("records/fieldGuide/guide") as typeof import("./guide.ts");
const { FieldGuidePanel } = loadSource("records/fieldGuide/FieldGuideMenu") as typeof import("./FieldGuideMenu");
const { RecordDataMenu } = loadSource("records/components/RecordDataMenu") as typeof import("../components/RecordDataMenu");
const { RecordFormFields } = loadSource("records/components/RecordFormFields") as typeof import("../components/RecordFormFields");
const modules = loadSource("workspace/useModuleConfiguration") as typeof import("../../workspace/useModuleConfiguration.ts");
const popover = loadSource("shared/ui/popover") as typeof import("../../shared/ui/popover");
const select = loadSource("shared/ui/select") as typeof import("../../shared/ui/select");

const noRules: ColumnValidationRules = {
  required: false, required_by: [], locked: false, min_length: null, max_length: null, has_pattern: false,
  pattern_description: null, allowed_values: [], mask_pattern: null, external_validation: false,
};

function field(name: string, rules: Partial<ColumnValidationRules> = {}, scriptDescription?: string): FieldDefinition {
  return {
    dataKey: name, displayName: name, originalDisplayName: name, dataType: "text", isLink: false, isComputed: false,
    columnInfo: {
      name, origin: "plain", validation: { ...noRules, ...rules },
      script: scriptDescription === undefined ? null : { description: scriptDescription },
    } as unknown as ColumnInfo,
  };
}

const rateText = "S = standard rate\nE = exempt\nAE = reverse charge, the buyer pays";
const rate = field("Rate", { has_pattern: true, pattern_description: rateText, allowed_values: ["", "S", "E", "AE"] });
const total = field("Total", {}, "Adds up\nevery line");
const note = field("Note", { allowed_values: ["a", "b"] });

function viewOf(def: FieldDefinition, index: number, choices: string[] | null = null): FieldView {
  return {
    index, def, value: "", displayValue: "—", diagnostic: "", diagnosticLevel: "", facts: [],
    modified: false, isBoolean: false, filterLocked: false, isComputedScript: false, choices,
  };
}

/** A column copied through a link, whose source column has a described script. */
function copied(name: string, sourceDescription: string, description?: string): FieldDefinition {
  const def = field(name, {}, description);
  return { ...def, columnInfo: { ...def.columnInfo!, origin: "linked_value", linked_value: {
    link_column: "Card", source_column: name, source_table: "cards", mode: "copied",
    source_script: { table: "cards", column: name, script: "", readable_formula: "", formula_preview: "", description: sourceDescription },
  } } };
}

/** Portals render nothing on a server, so what opens is rendered in place. */
function openInPlace(t: TestContext) {
  t.mock.method(popover, "PopoverContent", ({ children }: { children?: ReactNode }) => children);
  t.mock.method(select, "SelectContent", ({ footer }: { footer?: ReactNode }) => footer);
}

/** The bar below the form of a table without any pinned field. */
function bar(t: TestContext, fields: FieldDefinition[], active = 0) {
  t.mock.method(modules, "useWorkspaceSession", () => null);
  return renderToStaticMarkup(createElement(RecordDataMenu, {
    tabActive: true, form: createEmptyFormState("firm", "invoices", fields), active, fieldViews: fields.map((def, index) => viewOf(def, index)),
    formatter: {}, dataMenu: dataMenuLayout(undefined, undefined, () => {}), open: false, onOpenChange() {}, onSelectField() {},
  }));
}

test("a guide holds the descriptions of the validation and the script with the allowed choices", () => {
  assert.deepEqual(fieldGuide(rate), {
    dataKey: "Rate", name: "Rate", texts: [rateText],
    choices: [{ value: "S", label: "" }, { value: "E", label: "" }, { value: "AE", label: "" }],
  });
  assert.deepEqual(fieldGuide(total)?.texts, ["Adds up\nevery line"]);
  assert.deepEqual(fieldGuide(field("Both", { pattern_description: " Format " }, "Formula"))?.texts, ["Format", "Formula"]);
  assert.deepEqual(fieldGuide(field("Same", { pattern_description: "Same text" }, "Same text"))?.texts, ["Same text"]);
  const labelled = { ...rate, enumLabels: { S: "Standard" }, reservedOptions: ["AE"] };
  assert.deepEqual(fieldGuide(labelled)?.choices, [{ value: "S", label: "Standard" }, { value: "E", label: "" }]);
});

test("a copied column shows the guide of the script on its source column", (t) => {
  assert.deepEqual(fieldGuide(copied("Rate", rateText))?.texts, fieldGuide(field("Rate", {}, rateText))?.texts);
  assert.deepEqual(fieldGuide(copied("Rate", rateText, "Own text"))?.texts, ["Own text", rateText]);
  assert.deepEqual(fieldGuide(copied("Rate", rateText, rateText))?.texts, [rateText]);
  assert.equal(fieldGuide(copied("Rate", "")), null);
  openInPlace(t);
  assert.ok(bar(t, [copied("Rate", rateText)]).includes(rateText));
});

test("a field without a description has no guide, also when it has choices or an empty description", () => {
  assert.equal(fieldGuide(note), null);
  assert.equal(fieldGuide(field("Blank", { pattern_description: "  " }, " \n ")), null);
  assert.equal(fieldGuide({ ...note, columnInfo: undefined }), null);
  assert.deepEqual(fieldGuides([note, rate, total]).map((guide) => guide.dataKey), ["Rate", "Total"]);
});

test("the search looks in the name, the text and the choices", () => {
  const guide = fieldGuide({ ...rate, enumLabels: { S: "Basic" } })!;
  for (const needle of ["", "rate", "reverse charge", "ae", "basic"]) assert.ok(guideMatches(guide, needle), needle);
  assert.ok(!guideMatches(guide, "currency"));
});

test("the bar without pins offers the guide of the active field with its whole text", (t) => {
  assert.ok(bar(t, [rate, note]).includes(`title="${tr("field-guide-title", { column: "Rate" })}"`));
  openInPlace(t);
  const html = bar(t, [rate, note]);
  assert.ok(html.includes(rateText));
  assert.ok(html.includes(tr("field-guide-choices")));
  assert.match(html, /<p class="whitespace-pre-wrap /);
});

test("the bar stays while the cursor is on a field without a guide", (t) => {
  const html = bar(t, [rate, note], 1);
  assert.ok(html.includes(`title="${tr("field-guide")}"`));
});

test("a table without any description keeps the bar hidden when nothing is pinned", (t) => {
  assert.equal(bar(t, [note]), "");
});

test("the panel opens the active field and lists the other described fields closed", () => {
  const guides = fieldGuides([rate, note, total]);
  const panel = (activeKey: string) => renderToStaticMarkup(createElement(FieldGuidePanel, { guides, activeKey, close() {} }));
  const onRate = panel("Rate");
  assert.ok(onRate.includes(rateText));
  assert.ok(onRate.includes(tr("field-guide-others")));
  assert.ok(onRate.includes(">Total</span>"));
  assert.ok(!onRate.includes("Adds up"));
  const onNote = panel("Note");
  assert.ok(onNote.includes(">Rate</span>") && onNote.includes(">Total</span>"));
  assert.ok(!onNote.includes(rateText) && !onNote.includes(tr("field-guide-others")));
});

test("an open list of choices shows the guide of its field, and none when it is not described", (t) => {
  openInPlace(t);
  t.mock.method(modules, "useModuleTree", () => undefined);
  const row = (def: FieldDefinition) => {
    const form = createEmptyFormState("firm", "invoices", [def]);
    const noop = () => {};
    return renderToStaticMarkup(createElement(RecordFormFields, {
      tabActive: true, profile: "firm", bufferKey: "invoices", authServerId: "", authUserId: "", isPhone: false, touch: false,
      coarsePointer: () => false, busy: false, editing: true, recordAccess: { canInsert: true, canUpdate: true }, form,
      fieldViews: [viewOf(def, 0, ["", "S", "E", "AE"])], wide: false, fieldValidations: [], visitedFields: new Set(), active: 0, fieldEditing: 0,
      staleLinkColumns: new Set(), selection: null, cursor: 0, firstSelectedField: 0, lastSelectedField: 0, firstSelectedCursor: 0, lastSelectedCursor: 0,
      pricingCatalog: { tables: [], loading: false, error: "", refresh: noop },
      recordFieldsRef: { current: null }, activeLabelRef: { current: null }, openedByTapRef: { current: null },
      multilineEditor: () => false, canResetOverride: () => false,
    } as unknown as ComponentProps<typeof RecordFormFields>));
  };
  assert.ok(row(rate).includes(rateText));
  assert.doesNotMatch(row(note), /whitespace-pre-wrap/);
});

test("every locale has the texts of the guide without semicolons or dashes", () => {
  const keys = ["field-guide", "field-guide-title", "field-guide-others", "field-guide-search", "field-guide-choices"];
  for (const language of ["sk", "cs", "hu", "en"]) {
    const lines = readFileSync(new URL(`../../i18n/locales/${language}/main.ftl`, import.meta.url), "utf8").split("\n");
    for (const key of keys) {
      const found = lines.filter((line) => line.startsWith(`${key} = `));
      assert.equal(found.length, 1, `${language}.${key}`);
      const text = found[0].slice(key.length + 3);
      assert.ok(text.trim(), `${language}.${key}`);
      assert.doesNotMatch(text, /[;—–]/, `${language}.${key}`);
    }
  }
});
