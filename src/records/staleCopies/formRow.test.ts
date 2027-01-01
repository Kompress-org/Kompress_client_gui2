import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { ColumnInfo } from "../../tables/api.ts";
import type { CopiedField } from "../lib/copiedFields.ts";
import type { FieldDefinition } from "../lib/state.ts";
import type { StaleCopy } from "./staleCopies.ts";

const { translate: tr } = loadSource("i18n") as typeof import("../../i18n/index.ts");
const { createEmptyFormState } = loadSource("records/lib/state") as typeof import("../lib/state.ts");
const { RecordFormFields } = loadSource("records/components/RecordFormFields") as typeof import("../components/RecordFormFields");
const { FieldChoice } = loadSource("records/components/CopiedFieldsDialog") as typeof import("../components/CopiedFieldsDialog");

const price: FieldDefinition = {
  dataKey: "Cena", displayName: "Cena", originalDisplayName: "Cena", dataType: "numeric", isLink: false, isComputed: false,
  linkedValue: { linkColumn: "Karta", sourceColumn: "PC", mode: 1, overridable: true },
  columnInfo: {
    origin: "linked_value", fixed_currency: "EUR",
    linked_value: { link_column: "Karta", source_column: "PC", source_table: "Skladova_karta", mode: "copied", source_script: null },
  } as unknown as ColumnInfo,
};

type RowOptions = { stale?: boolean; manual?: boolean; active?: boolean; editing?: boolean; isPhone?: boolean; dirty?: boolean; canUpdate?: boolean; possible?: boolean };

/** The value column of the only row, which copied 12.00 while its source has 15.00. */
function row({ stale = true, manual = false, active = false, editing = false, isPhone = false, dirty = false, canUpdate = true, possible = true }: RowOptions = {}) {
  const form = createEmptyFormState("sklad", "Vydaj", [price]);
  form.id = "5";
  form.values = ["12.00"];
  form.valueOverrides = { Cena: { intent: "omitted", baseline: manual ? "manual" : "automatic", expected: manual ? "15.00" : "12.00" } };
  const staleCopies = new Map<string, StaleCopy>(stale ? [["Cena", { saved: "12.00", latest: "15.00" }]] : []);
  const html = renderToStaticMarkup(createElement(RecordFormFields, {
    tabActive: true, profile: "sklad", bufferKey: "Vydaj", authServerId: "", authUserId: "", isPhone, touch: isPhone,
    coarsePointer: () => isPhone, busy: false, editing, recordAccess: { canInsert: true, canUpdate }, form,
    fieldViews: [{
      index: 0, def: form.fields[0], value: "12.00", displayValue: "12.00", diagnostic: "", diagnosticLevel: "", facts: [],
      modified: false, isBoolean: false, filterLocked: false, isComputedScript: false, choices: null,
    }],
    wide: false, fieldValidations: [], visitedFields: new Set(), active: active ? 0 : -1, fieldEditing: editing ? 0 : null, staleLinkColumns: new Set(["Karta"]),
    selection: null, cursor: 0, firstSelectedField: 0, lastSelectedField: 0, firstSelectedCursor: 0, lastSelectedCursor: 0,
    pricingCatalog: { tables: [], loading: false, error: "", refresh() {} },
    recordFieldsRef: { current: null }, activeLabelRef: { current: null }, openedByTapRef: { current: null },
    multilineEditor: () => false, canResetOverride: () => true,
    staleCopies, dirty, onStaleCopy: possible ? () => {} : undefined,
  } as unknown as ComponentProps<typeof RecordFormFields>));
  const value = html.split('<div class="record-field-value"')[1];
  assert.ok(value, "the value column is rendered");
  return value;
}

const refresh = tr("stale-copy-refresh-to", { latest: "15.00 EUR" });
const keep = tr("stale-copy-keep", { saved: "12.00 EUR" });
const button = (html: string, title: string) => html.match(new RegExp(`<button[^>]*title="${title}"[^>]*>`))?.[0];

test("a copy that differs from its source offers Refresh and Keep as manual on its row", () => {
  for (const options of [{}, { active: true }, { active: true, editing: true }, { active: true, isPhone: true }]) {
    const value = row(options);
    assert.ok(value.includes(tr("stale-copy-changed", { latest: "15.00 EUR" })));
    assert.ok(button(value, refresh)?.includes(`aria-label="${refresh} · Cena"`));
    assert.ok(button(value, keep)?.includes(`aria-label="${keep} · Cena"`));
    assert.ok(value.includes(`<span>${tr("record-keep-manual")}</span>`));
    assert.doesNotMatch(value, /data-available/, "the quiet pencil gives way to the actions");
    assert.ok(!value.includes(tr("record-script-override")));
  }
});

test("a copy equal to its source keeps only its quiet pencil", () => {
  for (const editing of [false, true]) {
    const value = row({ stale: false, active: true, editing });
    assert.match(value, /data-available="true"/);
    assert.doesNotMatch(value, /record-override-button/);
    assert.ok(!value.includes(tr("record-keep-manual")));
  }
});

test("a value kept as manual shows as overridden with its reset and offers nothing else", () => {
  const value = row({ manual: true });
  assert.ok(value.includes(tr("record-script-override")));
  assert.match(value, /record-override-reset/);
  assert.equal(button(value, refresh), undefined);
  assert.equal(button(value, keep), undefined);
});

test("unsaved changes hold both actions back and say why, and a read only record offers none", () => {
  const value = row({ dirty: true });
  assert.match(button(value, refresh)!, /disabled/);
  assert.match(button(value, keep)!, /disabled/);
  assert.ok(value.includes(tr("stale-copy-unsaved")));
  assert.doesNotMatch(row({ canUpdate: false }), /record-override/);
});

test("a phone row out of focus, or one whose actions are not possible yet, only says that the source changed", () => {
  for (const options of [{ isPhone: true }, { possible: false }]) {
    const value = row(options);
    assert.ok(value.includes(tr("stale-copy-changed", { latest: "15.00 EUR" })));
    assert.doesNotMatch(value, /record-override-button/);
  }
});

const copied: CopiedField = {
  column: "Cena", field_type: "money", source_table: "Skladova_karta", source_id: "1111", source_revision: "1", latest_revision: "2",
  source_entry_id: null, latest_entry_id: null, overridable: true, manual: null,
  copied: { Money: { amount: "12.00", currency: "EUR" } }, latest: { Money: { amount: "15.00", currency: "EUR" } }, after: { Money: { amount: "12.00", currency: "EUR" } },
};
const choice = (field: CopiedField, extra: Partial<ComponentProps<typeof FieldChoice>> = {}) => renderToStaticMarkup(createElement(FieldChoice, {
  field, choice: "keep", reviewing: false, saving: false, onSelect: () => {}, ...extra,
}));

test("the copied values let a stale field stay, refresh or keep its value as manual", () => {
  const html = choice(copied);
  assert.equal(html.match(/type="radio"/g)?.length, 3);
  for (const key of ["copied-fields-unchanged", "gui-refresh", "record-keep-manual"] as const) assert.ok(html.includes(tr(key)));
  assert.ok(choice(copied, { reviewing: true, choice: "keep_as_manual" }).includes(tr("record-keep-manual")));
});

test("a strict, an equal and an already manual copy are never offered to be kept as manual", () => {
  for (const field of [{ ...copied, overridable: false }, { ...copied, latest: copied.copied }, { ...copied, manual: copied.copied }]) {
    assert.ok(!choice(field).includes(tr("record-keep-manual")));
  }
  assert.doesNotMatch(choice({ ...copied, overridable: false }), /type="radio"/);
  assert.equal(choice({ ...copied, manual: copied.copied }).match(/type="radio"/g)?.length, 4);
});
