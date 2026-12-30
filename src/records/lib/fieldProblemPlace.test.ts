import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ComponentProps, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { FieldDefinition } from "./state.ts";

// Closed popups and portals render nothing on the server, so the popup's content is written out in place.
const popover = loadSource("shared/ui/popover") as { PopoverContent: unknown };
popover.PopoverContent = ({ children }: { children?: ReactNode }) => createElement("section", { "data-popup": "" }, children);

const { COMPANY_DIRECTORY_TABLE } = loadSource("records/lib/companies") as typeof import("./companies.ts");
const { createEmptyFormState } = loadSource("records/lib/state") as typeof import("./state.ts");
const { TooltipProvider } = loadSource("shared/ui/tooltip") as typeof import("../../shared/ui/tooltip");
const { RecordFieldDetails, RecordFormFields } = loadSource("records/components/RecordFormFields") as typeof import("../components/RecordFormFields");

const problem = "a value is required";
const field = (extra: Partial<FieldDefinition>): FieldDefinition => ({
  dataKey: "Buyer", displayName: "Buyer", originalDisplayName: "Buyer", dataType: "text", isLink: false, isComputed: false, ...extra,
});
const link = (linkTargetTable: string) =>
  field({ dataType: `link(${linkTargetTable})`, isLink: true, linkTargetTable, linkDisplayColumns: ["name"] });
const suggestingFields = {
  company: link(COMPANY_DIRECTORY_TABLE),
  "record link": link("customers"),
  "account number": field({ dataType: "account", isAccountNumber: true }),
};

/** The form's rows and its details, with the only field failing validation while it is edited. */
function render(def: FieldDefinition, isPhone: boolean) {
  const form = createEmptyFormState("firm", "orders", [def]);
  const fieldViews = [{
    index: 0, def: form.fields[0], value: "", displayValue: "—", diagnostic: problem, diagnosticLevel: "error", facts: [],
    modified: false, isBoolean: false, filterLocked: false, isComputedScript: false, choices: null,
  }];
  const noop = () => {};
  const rows = renderToStaticMarkup(createElement(TooltipProvider, null, createElement(RecordFormFields, {
    tabActive: true, profile: "firm", bufferKey: "orders", authServerId: "", authUserId: "", isPhone, touch: isPhone,
    coarsePointer: () => isPhone, busy: false, editing: true, recordAccess: { canInsert: true, canUpdate: true }, form, fieldViews,
    wide: false, fieldValidations: [], visitedFields: new Set([0]), active: 0, fieldEditing: 0, staleLinkColumns: new Set(),
    selection: null, cursor: 0, firstSelectedField: 0, lastSelectedField: 0, firstSelectedCursor: 0, lastSelectedCursor: 0,
    pricingCatalog: { tables: [], loading: false, error: "", refresh: noop },
    recordFieldsRef: { current: null }, activeLabelRef: { current: null }, openedByTapRef: { current: null },
    multilineEditor: () => false, canResetOverride: () => false,
  } as unknown as ComponentProps<typeof RecordFormFields>)));
  const details = renderToStaticMarkup(createElement(RecordFieldDetails, {
    isActive: true, isPhone, busy: false, form, fieldViews, active: 0, fieldInfo: null, showActiveDiagnostic: true,
    newerLinksByColumn: {}, fieldValuesByKey: {}, fieldLinkDisplayByKey: {}, modifiedFieldKeys: new Set(),
    pricing: { bindings: [] }, summaryFor: () => undefined, canResetOverride: () => false, onResetOverride: noop,
    onSetFieldInfo: noop, onSelectFieldByKey: noop, targetFormatter: {},
  } as unknown as ComponentProps<typeof RecordFieldDetails>));
  return { rows, details };
}

const count = (html: string) => html.split(problem).length - 1;

for (const [name, def] of Object.entries(suggestingFields)) {
  test(`the ${name} suggestions leave a validation error in its usual place`, () => {
    for (const isPhone of [false, true]) {
      const { rows, details } = render(def, isPhone);
      const popup = rows.match(/<section data-popup="">([\s\S]*?)<\/section>/);
      assert.ok(popup, "the suggestions are rendered");
      assert.equal(count(popup[1]), 0);
      // Phones spell it out below the row, desktop in the active field's hint.
      assert.equal(count(rows), isPhone ? 1 : 0);
      assert.equal(count(details), isPhone ? 0 : 1);
    }
  });
}
