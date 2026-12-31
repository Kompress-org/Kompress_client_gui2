import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { ColumnInfo } from "../../tables/api.ts";
import type { FieldDefinition } from "../lib/state.ts";

const { translate: tr } = loadSource("i18n") as typeof import("../../i18n/index.ts");
const { createEmptyFormState } = loadSource("records/lib/state") as typeof import("../lib/state.ts");
const { RecordFormFields } = loadSource("records/components/RecordFormFields") as typeof import("../components/RecordFormFields");

const price: FieldDefinition = {
  dataKey: "Price", displayName: "Price", originalDisplayName: "Price", dataType: "text", isLink: false, isComputed: false,
  linkedValue: { linkColumn: "Item", sourceColumn: "Price", overridable: true },
  columnInfo: {
    origin: "linked_value",
    linked_value: { link_column: "Item", source_column: "Price", source_table: "items", mode: "copied", source_script: null },
  } as unknown as ColumnInfo,
};

const total: FieldDefinition = {
  dataKey: "Total", displayName: "Total", originalDisplayName: "Total", dataType: "text", isLink: false, isComputed: false, overridableScript: true,
};

type RowOptions = { def?: FieldDefinition; copy?: string; manual?: boolean; active?: boolean; editing?: boolean; isPhone?: boolean; canReset?: boolean };

/** The label column and the value column of the only row. */
function row({ def = price, copy = "10", manual = true, active = false, editing = false, isPhone = false, canReset = true }: RowOptions) {
  const form = createEmptyFormState("firm", "orders", [def]);
  form.id = "5";
  form.values = ["15"];
  form.valueOverrides = { [def.dataKey]: { intent: manual ? "manual" : "omitted", baseline: "automatic", expected: manual ? copy : "15" } };
  const html = renderToStaticMarkup(createElement(RecordFormFields, {
    tabActive: true, profile: "firm", bufferKey: "orders", authServerId: "", authUserId: "", isPhone, touch: isPhone,
    coarsePointer: () => isPhone, busy: false, editing, recordAccess: { canInsert: true, canUpdate: true }, form,
    fieldViews: [{
      index: 0, def: form.fields[0], value: "15", displayValue: "15", diagnostic: "", diagnosticLevel: "", facts: [],
      modified: false, isBoolean: false, filterLocked: false, isComputedScript: false, choices: null,
    }],
    wide: false, fieldValidations: [], visitedFields: new Set(), active: active ? 0 : -1, fieldEditing: editing ? 0 : null, staleLinkColumns: new Set(),
    selection: null, cursor: 0, firstSelectedField: 0, lastSelectedField: 0, firstSelectedCursor: 0, lastSelectedCursor: 0,
    pricingCatalog: { tables: [], loading: false, error: "", refresh() {} },
    recordFieldsRef: { current: null }, activeLabelRef: { current: null }, openedByTapRef: { current: null },
    multilineEditor: () => false, canResetOverride: () => canReset,
  } as unknown as ComponentProps<typeof RecordFormFields>));
  const [label, value] = html.split('<div class="record-field-value"');
  assert.ok(value, "the value column is rendered");
  return { label, value };
}

const resetTitle = tr("override-reset-copied-to", { value: "10" });
const resetButton = /<button[^>]*record-override-reset[^>]*>/;

test("the override and its reset sit after the value and leave the label column alone", () => {
  for (const options of [{}, { active: true }, { active: true, editing: true }, { active: true, isPhone: true }]) {
    const { label, value } = row(options);
    assert.doesNotMatch(label, /<button|record-override/);
    assert.ok(!label.includes(tr("record-script-override")));
    assert.match(value, /^ data-override="true"/);
    assert.ok(value.indexOf("15") < value.indexOf("record-override-state"), "the mark follows the value");
    assert.ok(value.indexOf("record-override-state") < value.indexOf("record-override-reset"));
    assert.ok(value.match(resetButton)![0].includes(`aria-label="${resetTitle} · Price"`));
    assert.ok(value.match(resetButton)![0].includes(`title="${resetTitle}"`));
    assert.ok(!value.includes(tr("record-keep-manual")));
  }
});

test("an override shows no warning dot beside the origin icon", () => {
  const { label } = row({});
  assert.match(label, /record-field-origin-icon[^>]*data-tone="muted"/);
});

test("desktop keeps room for the button on every row, phones only on the focused one", () => {
  assert.match(row({}).value.match(resetButton)![0], /tabindex="-1"/i);
  assert.doesNotMatch(row({ active: true }).value.match(resetButton)![0], /tabindex/i);
  const idle = row({ isPhone: true }).value;
  assert.match(idle, /record-override-state/);
  assert.doesNotMatch(idle, resetButton);
  assert.match(row({ isPhone: true, active: true }).value, resetButton);
  const refused = row({ active: true, canReset: false }).value;
  assert.match(refused, /record-override-state/);
  assert.doesNotMatch(refused, resetButton);
});

test("keeping the automatic value while editing is one compact button after the editor", () => {
  const { label, value } = row({ def: total, manual: false, active: true, editing: true });
  assert.doesNotMatch(label, /<button/);
  assert.ok(value.includes(`aria-label="${tr("record-keep-manual")}"`));
  assert.ok(value.includes(`<span>${tr("record-keep-manual-short")}</span>`));
  assert.doesNotMatch(value, /record-override-state/);
  assert.doesNotMatch(row({ def: total, manual: false, active: true }).value, /record-override|data-override/);
});

test("a copied field holding its copied value shows no override, no reset and no offer to keep it", () => {
  for (const manual of [true, false]) {
    const { value } = row({ copy: "15", manual, active: true, editing: true });
    assert.doesNotMatch(value, /record-override|data-override/);
  }
});

test("the reset button appears on the active or hovered row, finger sized on touch, and its text folds when narrow", () => {
  const css = readFileSync(new URL("../../index.css", import.meta.url), "utf8");
  assert.match(css, /\.record-override-reset \{\s*visibility: hidden;/);
  assert.match(css, /\.record-field-row\[data-active="true"\] \.record-override-reset \{\s*visibility: visible;/);
  assert.match(css, /@media \(hover: hover\) \{\s*\.record-field-row:hover \.record-override-reset \{\s*visibility: visible;/);
  assert.match(css, /\.record-field-row \.record-override-button \{\s*min-width: 44px;\s*min-height: 44px;/);
  assert.match(css, /@container \(width < 18em\) \{[^}]*\.record-override-state > span/);
});
