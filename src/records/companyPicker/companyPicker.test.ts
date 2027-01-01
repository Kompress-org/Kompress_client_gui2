import assert from "node:assert/strict";
import test from "node:test";
import { Children, createElement, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { CompanySelection } from "../lib/companies.ts";
import type { FieldDefinition, FormStateShape } from "../lib/state.ts";

const { translate } = loadSource("i18n") as typeof import("../../i18n");
const { COMPANY_DIRECTORY_TABLE, CompanyDirectory } = loadSource("records/lib/companies") as typeof import("../lib/companies.ts");
const { mergeHydratedLinks } = loadSource("records/lib/linkVersions") as typeof import("../lib/linkVersions.ts");
const { createEmptyFormState, pendingLinkHydrations, setFieldValue } = loadSource("records/lib/state") as typeof import("../lib/state.ts");
const { RecordFormFields } = loadSource("records/components/RecordFormFields") as typeof import("../components/RecordFormFields");
const { RecordModals } = loadSource("records/components/RecordModals") as typeof import("../components/RecordModals");
const { RecordPickDialog } = loadSource("records/components/RecordPickDialog") as typeof import("../components/RecordPickDialog");
const { CompanyPickDialog, CompanyPickPanel } = loadSource("records/companyPicker/CompanyPickDialog") as typeof import("./CompanyPickDialog");
const { RecordFilterFields } = loadSource("records/components/RecordFilterFields") as typeof import("../components/RecordFilterFields");

const field = (dataKey: string, extra: Partial<FieldDefinition> = {}): FieldDefinition => ({
  dataKey, displayName: dataKey, originalDisplayName: dataKey, dataType: "text", isLink: false, isComputed: false, ...extra,
});
const link = (dataKey: string, linkTargetTable: string) =>
  field(dataKey, { dataType: `link(${linkTargetTable})`, isLink: true, linkTargetTable, linkDisplayColumns: ["name"] });

/** The form with its first field being edited. */
function editedForm(target: string): string {
  const form = createEmptyFormState("firm", "orders", [link("Buyer", target)]);
  const noop = () => {};
  return renderToStaticMarkup(createElement(RecordFormFields, {
    tabActive: true, profile: "firm", bufferKey: "orders", authServerId: "", authUserId: "", isPhone: false, touch: false,
    coarsePointer: () => false, busy: false, editing: true, recordAccess: { canInsert: true, canUpdate: true }, form,
    fieldViews: [{
      index: 0, def: form.fields[0], value: "", displayValue: "—", diagnostic: "", diagnosticLevel: "", facts: [],
      modified: false, isBoolean: false, filterLocked: false, isComputedScript: false, choices: null,
    }],
    wide: false, fieldValidations: [], visitedFields: new Set(), active: 0, fieldEditing: 0, staleLinkColumns: new Set(),
    selection: null, cursor: 0, firstSelectedField: 0, lastSelectedField: 0, firstSelectedCursor: 0, lastSelectedCursor: 0,
    pricingCatalog: { tables: [], loading: false, error: "", refresh: noop },
    recordFieldsRef: { current: null }, activeLabelRef: { current: null }, openedByTapRef: { current: null },
    multilineEditor: () => false, canResetOverride: () => false,
  } as unknown as ComponentProps<typeof RecordFormFields>));
}

test("a company link has the Pick button of every other link", () => {
  const pickButtons = (html: string) => [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].filter(([, text]) => text === translate("gui-pick")).length;
  const company = editedForm(COMPANY_DIRECTORY_TABLE);
  assert.equal(pickButtons(company), 1);
  assert.match(company, /data-company-input/);
  const other = editedForm("customers");
  assert.equal(pickButtons(other), 1);
  assert.doesNotMatch(other, /data-company-input/);
});

test("filtering by a company offers the rows of the directory like any other link", () => {
  const html = (target: string) => renderToStaticMarkup(createElement(RecordFilterFields, {
    profile: "firm", fields: [link("Buyer", target)],
    filterEntry: [{ id: 0, fieldIndex: 0, field: { kind: "linked", column: "Buyer", value: "" }, display: null }],
    filterActive: 0, filterEditing: true, isPhone: false, touch: false, busy: false, activeLabelRef: { current: null },
    onSetFilterActive() {}, onSetFilterEditing() {}, onUpdateSlot() {},
  }));
  assert.match(html("customers"), /role="combobox"/);
  assert.match(html(COMPANY_DIRECTORY_TABLE), /role="combobox"/);
});

/** The picker the record page shows for a link, with what it was given. */
function shownPicker(form: FormStateShape, target: string, onSelectLink: (...args: unknown[]) => void = () => {}) {
  const page = RecordModals({
    isActive: true, isPhone: false, editing: true, dirty: false, busy: false, canUpdate: true, form,
    linkPickerOpen: true, linkPickerProfile: "firm", linkPickerField: "Buyer", linkPickerTarget: target, linkPickerQuery: "kompre",
    currencyNotice: null, conflictState: null, noticesOpen: false, linkReview: [], onLinkPickerOpenChange() {}, onSelectLink, onOpenCompanyCreate() {},
  } as unknown as ComponentProps<typeof RecordModals>) as ReactElement<{ children: ReactNode }>;
  const pickers = (Children.toArray(page.props.children) as ReactElement[]).filter(({ type }) => type === CompanyPickDialog || type === RecordPickDialog);
  assert.equal(pickers.length, 1);
  return pickers[0];
}

test("Pick on a company link searches the register chosen beside it, and hands on the verified company", () => {
  const form = createEmptyFormState("global", "adresar", [
    link("Buyer", COMPANY_DIRECTORY_TABLE),
    field("Origin", { companySource: { linkColumn: "Buyer", options: [
      { value: "Slovakia (RPO)", directory: CompanyDirectory.Sk }, { value: "World", directory: CompanyDirectory.International },
    ] } }),
  ]);
  const props = (onSelect?: (...args: unknown[]) => void) => {
    const picker = shownPicker(form, COMPANY_DIRECTORY_TABLE, onSelect);
    assert.equal(picker.type, CompanyPickDialog);
    return picker.props as ComponentProps<typeof CompanyPickDialog>;
  };
  assert.equal(props().directory, undefined);
  for (const [register, directory] of [["Slovakia (RPO)", CompanyDirectory.Sk], ["World", CompanyDirectory.International]] as const) {
    setFieldValue(form, 1, register, true);
    const { profile, directory: searched, register: shown, initialQuery } = props();
    assert.deepEqual([profile, searched, shown, initialQuery], ["global", directory, register, "kompre"]);
  }
  const picked: unknown[][] = [];
  const company = { id: "8", revision: "3", preview_changed: false, details: { name: "Kompress" } } as CompanySelection;
  props((...args) => picked.push(args)).onSelect(company);
  assert.deepEqual(picked, [["8", [], company]]);
});

test("Pick on any other link keeps choosing from its rows", () => {
  const picker = shownPicker(createEmptyFormState("firm", "orders", [link("Buyer", "customers")]), "customers");
  assert.equal(picker.type, RecordPickDialog);
  assert.equal((picker.props as ComponentProps<typeof RecordPickDialog>).targetTable, "customers");
});

test("the company picker starts from the typed text and names the register", () => {
  const html = renderToStaticMarkup(createElement(CompanyPickPanel, {
    profile: "global", fieldName: "Firma", directory: CompanyDirectory.Sk, register: "Slovakia (RPO)", initialQuery: "kompre",
    touch: false, onSelect() {}, onCreate() {},
  }));
  assert.match(html, /<input[^>]*value="kompre"/);
  assert.match(html, /Slovakia \(RPO\)/);
  assert.ok(html.includes(translate("companies-create-manual")));
});

function savedOrder(): FormStateShape {
  const form = createEmptyFormState("firm", "orders", [
    link("Buyer", COMPANY_DIRECTORY_TABLE),
    field("City", { linkedValue: { linkColumn: "Buyer", sourceColumn: "city", mode: 0 }, isComputed: true }),
  ]);
  form.id = "5";
  form.values = ["7", "Nitra"];
  form.baselineValues = [...form.values];
  form.resolvedLinks = { Buyer: { id: "7", status: 0, effective: { source_revision: "2", data: { name: "Saved Ltd", city: "Nitra" }, row_display_values: ["Saved Ltd"] } } };
  return form;
}

test("a picked company fills its name and the linked fields", () => {
  const form = savedOrder();
  setFieldValue(form, 0, "8", true);
  assert.equal(form.values[1], "");
  const [pending] = pendingLinkHydrations(form);
  assert.deepEqual(pending, { fieldIndex: 0, tableName: COMPANY_DIRECTORY_TABLE, id: "8" });
  const merged = mergeHydratedLinks(form, form, [{ link: pending, response: { data: { name: "Other Ltd", city: "Brno" }, row_display_values: ["Other Ltd"] } }]);
  assert.deepEqual(merged?.values, ["8", "Brno"]);
  assert.equal(merged?.linkDisplayMap[0], "Other Ltd");
});

test("picking the saved company again after a search brings back its name without a fetch", () => {
  const form = savedOrder();
  setFieldValue(form, 0, "", true);
  setFieldValue(form, 0, "7", true);
  assert.deepEqual(pendingLinkHydrations(form), []);
  assert.equal(form.linkDisplayMap[0], undefined);
  const merged = mergeHydratedLinks(form, form, []);
  assert.deepEqual(merged?.values, ["7", "Nitra"]);
  assert.equal(merged?.linkDisplayMap[0], "Saved Ltd");
});
