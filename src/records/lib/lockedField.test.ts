import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { FieldView } from "./recordEditorHelpers.ts";
import type { FieldDefinition } from "./state.ts";

const { translate: tr } = loadSource("i18n") as typeof import("../../i18n/index.ts");
const { createEmptyFormState } = loadSource("records/lib/state") as typeof import("./state.ts");
const { fieldSummaryInfo } = loadSource("records/lib/fieldInfo") as typeof import("./fieldInfo.ts");
const { RecordFieldDetails, RecordFormFields } = loadSource("records/components/RecordFormFields") as typeof import("../components/RecordFormFields");

const plain: FieldDefinition = {
  dataKey: "Buyer reference", displayName: "Buyer reference", originalDisplayName: "Buyer reference",
  dataType: "text", isLink: false, isComputed: false,
};
const link: FieldDefinition = { ...plain, dataType: "link(customers)", isLink: true, linkTargetTable: "customers", linkDisplayColumns: ["name"] };

/** The only field of a saved draft, with the cursor on it in edit mode. */
function render(def: FieldDefinition, value: string, lockedBy: string | undefined, isPhone = false) {
  const form = createEmptyFormState("firm", "einvoices", [def]);
  form.id = "5";
  form.values = [value];
  const view: FieldView = {
    index: 0, def: form.fields[0], value, displayValue: value || "—", diagnostic: "", diagnosticLevel: "", facts: [],
    modified: false, isBoolean: false, filterLocked: lockedBy !== undefined, lockedBy, isComputedScript: false, choices: null,
  };
  const noop = () => {};
  const row = renderToStaticMarkup(createElement(RecordFormFields, {
    tabActive: true, profile: "firm", bufferKey: "einvoices", authServerId: "", authUserId: "", isPhone, touch: isPhone,
    coarsePointer: () => isPhone, busy: false, editing: true, recordAccess: { canInsert: true, canUpdate: true }, form, fieldViews: [view],
    wide: false, fieldValidations: [], visitedFields: new Set(), active: 0, fieldEditing: 0, staleLinkColumns: new Set(),
    selection: null, cursor: 0, firstSelectedField: 0, lastSelectedField: 0, firstSelectedCursor: 0, lastSelectedCursor: 0,
    pricingCatalog: { tables: [], loading: false, error: "", refresh: noop },
    recordFieldsRef: { current: null }, activeLabelRef: { current: null }, openedByTapRef: { current: null },
    multilineEditor: () => false, canResetOverride: () => false,
  } as unknown as ComponentProps<typeof RecordFormFields>));
  const details = renderToStaticMarkup(createElement(RecordFieldDetails, {
    isActive: true, isPhone, busy: false, form, fieldViews: [view], active: 0, fieldInfo: null, showActiveDiagnostic: true,
    newerLinksByColumn: {}, fieldValuesByKey: {}, fieldLinkDisplayByKey: {}, modifiedFieldKeys: new Set(),
    pricing: { bindings: [] }, summaryFor: () => fieldSummaryInfo(def, { filterLocked: view.filterLocked, lockedBy }),
    canResetOverride: () => false, onResetOverride: noop, onSetFieldInfo: noop, onSelectFieldByKey: noop, targetFormatter: {},
  } as unknown as ComponentProps<typeof RecordFieldDetails>));
  return { row, details };
}

test("a field that another table fills in has no editor and names the table, also while it is blank", () => {
  const from = tr("field-locked-from", { table: "Zakazka" });
  for (const def of [plain, link]) for (const value of ["7", ""]) {
    const { row, details } = render(def, value, "Zakazka");
    assert.doesNotMatch(row, /data-record-field-editor|data-editable/);
    assert.ok(row.includes(`<span>${from}</span>`));
    assert.ok(row.includes(`title="${tr("field-locked-from-hint", { table: "Zakazka" })}"`));
    assert.ok(details.includes(from));
  }
  // The row of a phone has no room, so there the details name the table.
  const phone = render(plain, "7", "Zakazka", true).row;
  assert.doesNotMatch(phone, /data-record-field-editor|data-editable|record-calculated/);
});

test("without the right to read the table the field is only shown as locked", () => {
  const { row } = render(plain, "7", "");
  assert.doesNotMatch(row, /data-record-field-editor/);
  assert.ok(row.includes(`<span>${tr("field-summary-locked")}</span>`));
});

test("every other field of the same record keeps its editor", () => {
  const { row } = render(plain, "7", undefined);
  assert.match(row, /data-editable="true"/);
  assert.match(row, /data-record-field-editor/);
  assert.doesNotMatch(row, /record-calculated/);
});
