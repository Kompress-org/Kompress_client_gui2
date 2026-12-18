import { useMemo, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MutableRefObject, type RefObject } from "react";
import { flushSync } from "react-dom";
import { CircleAlert, ExternalLink, Pin, PinOff, TriangleAlert } from "lucide-react";
import { translate as tr } from "@/i18n";
import { AccountNumber } from "@/modules/accounting/components/AccountNumber";
import { rateModeLabel } from "@/modules/exchange_rates/currencyConversion";
import { revaluationChoices } from "@/modules/exchange_rates/revaluation";
import { CatalogReferenceInput } from "@/modules/pricing/components/CatalogReferenceInput";
import { PriceDecisionDetails } from "@/modules/pricing/components/PriceFieldTools";
import type { usePricingCatalog } from "@/modules/pricing/hooks/usePricingCatalog";
import type { useRecordPricing } from "@/modules/pricing/hooks/useRecordPricing";
import { catalogReferenceChoices } from "@/modules/pricing/lib/catalogReferences";
import { priceColumn } from "@/modules/pricing/lib/pricingState";
import { AccountNumberInput } from "@/records/components/AccountNumberInput";
import { CompanyInput } from "@/records/components/CompanyInput";
import { FieldDetailsPopover, FieldInspectorCard } from "@/records/components/FieldInspectorCard";
import { FieldOriginIcon } from "@/records/components/FieldOriginIcon";
import { FieldSummary } from "@/records/components/FieldSummary";
import { RecordLinkInput } from "@/records/components/RecordLinkInput";
import { COMPANY_DIRECTORY_TABLE, companyFieldDirectory, isCompanyTable } from "@/records/lib/companies";
import { hasVisibleScriptOverride } from "@/records/lib/computedScripts";
import { fieldSummaryInfo, fieldTagInfo, linkedFieldSource } from "@/records/lib/fieldInfo";
import {
  accountingPeriodForField,
  linkedRowSnapshot,
  pinnedLinkGroups,
  type AccountingPeriodSummary,
  type ConversionEvidenceInfo,
  type EffectivePinnedLinkField,
  type TargetTableFormatter,
  type UiHelperOwnColumn,
} from "@/records/lib/linkedRowInfo";
import type { NewerLinkedValues } from "@/records/lib/linkVersions";
import { isNumberDataType, mobileInputProps } from "@/records/lib/mobileInput";
import { hiddenPhoneExtension } from "@/records/lib/phoneExtension";
import { recordCanvasSegments, type FieldView } from "@/records/lib/recordEditorHelpers";
import { semanticKindFor } from "@/records/lib/semantics";
import type { FormStateShape } from "@/records/lib/state";
import type { FieldValidation } from "@/records/lib/validation";
import type { RecordFormSelection } from "@/records/recordForm";
import { Placeholder } from "@/shared/layout/Placeholder";
import { temporalInputType } from "@/shared/temporal/temporal";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { DatePicker } from "@/shared/ui/date-picker";
import { Input } from "@/shared/ui/input";
import { MiddleEllipsis } from "@/shared/ui/middle-ellipsis";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import { Textarea } from "@/shared/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import { WrappingInput } from "@/shared/ui/wrapping-input";

function recordCanvasText(value: string, cursor: number | null, from: number, to: number) {
  const segments = recordCanvasSegments(value, cursor, from, to);
  if (!segments.length) return "\u00a0";
  return segments.map((segment) => (
    segment.kind === "plain"
      ? segment.text
      : <span key={segment.start} className={segment.kind === "caret" ? "record-canvas-caret" : "record-canvas-selection"}>{segment.text}</span>
  ));
}

export type RecordFormFieldsProps = {
  profile: string;
  recordTitle?: string;
  dirty?: boolean;
  savedVersion?: string | null;
  filterActive?: boolean;
  bufferKey: string;
  authServerId: string;
  authUserId: string;
  isPhone: boolean;
  touch: boolean;
  coarsePointer: () => boolean;
  busy: boolean;
  editing: boolean;
  viewingSavedVersion: boolean;
  recordAccess: { canInsert: boolean; canUpdate: boolean };
  form: FormStateShape;
  fieldViews: FieldView[];
  fieldValidations: Array<FieldValidation | null>;
  visitedFields: ReadonlySet<number>;
  active: number;
  fieldEditing: number | null;
  staleLinkColumns: Set<string>;
  selection: RecordFormSelection;
  cursor: number;
  firstSelectedField: number;
  lastSelectedField: number;
  firstSelectedCursor: number;
  lastSelectedCursor: number;
  pricingCatalog: ReturnType<typeof usePricingCatalog>;
  recordFieldsRef: RefObject<HTMLDivElement | null>;
  activeLabelRef: RefObject<HTMLDivElement | null>;
  openedByTapRef: MutableRefObject<number | null>;
  multilineEditor: (field: FieldView) => boolean;
  canResetOverride: (field: FieldView) => boolean;
  onResetOverride: (index: number) => void;
  onSetActive: (index: number) => void;
  onSetStatusHint: (hint: string) => void;
  onOpenFieldInfo: (index: number) => void;
  onBeginFieldEdit: (field: FieldView | undefined) => void;
  onFinishFieldEdit: () => void;
  onEditFieldByTouch: (field: FieldView) => boolean;
  onSetBooleanFieldDirectly: (field: FieldView, value: string) => void;
  onFieldChoiceKeyDown: (event: ReactKeyboardEvent) => void;
  onUpdateField: (dataKey: string, value: string) => void;
  onFillTodayWord: (dataKey: string, text: string) => void;
  onUpdateCompanyQuery: (dataKey: string, query: string) => void;
  onUpdateLinkField: (fieldIndex: number, id: string, displayValues: string[]) => void;
  onOpenCompanyCreate: () => void;
  onOpenLinkPicker: (dataKey: string, targetTable: string, query?: string) => void;
  onGoToDefinition: (field: FieldView) => void;
  onEnterEditAtField?: (index: number) => void;
};

export function RecordFormFields({
  profile,
  recordTitle,
  dirty = false,
  savedVersion = null,
  filterActive = false,
  bufferKey,
  authServerId,
  authUserId,
  isPhone,
  touch,
  coarsePointer,
  busy,
  editing,
  viewingSavedVersion,
  recordAccess,
  form,
  fieldViews,
  fieldValidations,
  visitedFields,
  active,
  fieldEditing,
  staleLinkColumns,
  selection,
  cursor,
  firstSelectedField,
  lastSelectedField,
  firstSelectedCursor,
  lastSelectedCursor,
  pricingCatalog,
  recordFieldsRef,
  activeLabelRef,
  openedByTapRef,
  multilineEditor,
  canResetOverride,
  onResetOverride,
  onSetActive,
  onSetStatusHint,
  onOpenFieldInfo,
  onBeginFieldEdit,
  onFinishFieldEdit,
  onEditFieldByTouch,
  onSetBooleanFieldDirectly,
  onFieldChoiceKeyDown,
  onUpdateField,
  onFillTodayWord,
  onUpdateCompanyQuery,
  onUpdateLinkField,
  onOpenCompanyCreate,
  onOpenLinkPicker,
  onGoToDefinition,
  onEnterEditAtField,
}: RecordFormFieldsProps) {
  // What was last typed into each link field, so Pick… searches for it like the list's own last row does.
  const typedLinkQueries = useRef<Record<string, string>>({});
  const headerHeading = recordTitle || (form.id ? `#${form.id}` : tr("record-grid-new-row"));

  return (
    fieldViews.length === 0 ? (
      <Placeholder>
        {busy ? tr("common-loading") : tr("msg-no-fields")}
      </Placeholder>
    ) : (
      <>
        {!isPhone && (
          <div className="mb-1.5 flex flex-wrap items-center gap-2 border-b px-2 py-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <h2 className="min-w-0 truncate text-base font-semibold" title={headerHeading}>{headerHeading}</h2>
              {recordTitle && form.id && (
                <Badge variant="outline" className="shrink-0 font-mono text-xs">#{form.id}</Badge>
              )}
            </div>
            {(dirty || viewingSavedVersion || filterActive) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {dirty && (
                  <Badge variant="outline" className="text-xs text-warning-text">
                    {tr("record-header-unsaved")}
                  </Badge>
                )}
                {viewingSavedVersion && (
                  <Badge variant="secondary" className="font-mono text-xs">
                    {savedVersion ? tr("dynamic-saved-version", { version: savedVersion }) : tr("gui-saved-version")}
                  </Badge>
                )}
                {filterActive && (
                  <Badge variant="secondary" className="text-xs">
                    {tr("record-header-filter-active")}
                  </Badge>
                )}
              </div>
            )}
          </div>
        )}
        <div
          ref={recordFieldsRef}
          className="record-fields"
          data-wide={fieldViews.length > 24 || undefined}
          style={{ "--record-rows": Math.ceil(fieldViews.filter((f) => !hiddenPhoneExtension(form.fields, form.values, f.index, active, semanticKindFor)).length / 2) } as CSSProperties}
        >
          {fieldViews.map((f) => {
            if (form && hiddenPhoneExtension(form.fields, form.values, f.index, active, semanticKindFor)) return null;
            const override = form.scriptOverrides?.[f.def.dataKey];
            const isFieldActive = f.index === active;
            const selected = selection !== null && f.index >= firstSelectedField && f.index <= lastSelectedField;
            const fieldReadOnly = viewingSavedVersion || f.def.isComputed || f.filterLocked || !!f.def.childReference
              || (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert);
            const inlinePhoneBoolean = isPhone && !fieldReadOnly && f.isBoolean;
            const rawText = !f.def.isLink && !f.def.isAccountNumber && !f.def.catalogReference && !f.isBoolean
              && !temporalInputType(f.def.dataType) && f.linkDisplay === undefined && !form.companyQueries?.[f.def.dataKey]
              && f.value === (form.values[f.index] ?? "") && (f.displayValue === f.value || (f.value === "" && f.displayValue === "—"));
            // Phones never show desktop Helix's character block cursor.
            const canvasText = !isPhone && !editing && rawText && (isFieldActive || (selected && selection?.kind === "chars"))
              ? recordCanvasText(
                f.value,
                isFieldActive ? cursor : null,
                selected && selection?.kind === "chars" ? (f.index === firstSelectedField ? firstSelectedCursor : 0) : Infinity,
                f.index === lastSelectedField ? lastSelectedCursor : Infinity,
              )
              : null;
            const shownDiagnostic = visitedFields.has(f.index) ? f.diagnostic : "";
            const fieldTag = fieldTagInfo(f.def, { overridden: hasVisibleScriptOverride(override), stale: staleLinkColumns.has(f.def.dataKey) });
            const validation = fieldValidations[f.index];
            const requiredBy = validation?.required_by ?? [];
            const isRequired = Boolean(validation?.required);
            const isConditionallyRequired = !isRequired && requiredBy.length > 0;
            const requiredTitle = requiredBy.length > 0
              ? tr("field-rule-required-by", { columns: requiredBy.join(", ") })
              : isRequired
                ? tr("field-rule-required")
                : undefined;
            const problem = shownDiagnostic && <div className="record-field-diagnostic" data-level={f.diagnosticLevel} role="status">{shownDiagnostic}</div>;
            const isEmptyEditableOnPhone = isPhone && !fieldReadOnly && !f.value && !f.linkDisplay && !form.companyQueries?.[f.def.dataKey];
            // Phones show every value on one line and the focused field in full (desktop is meant to follow).
            // Amounts and dates are never cut, since a hidden digit reads as a different value. They wrap instead.
            const numberValue = isNumberDataType(f.def.dataType);
            const neverCut = numberValue || semanticKindFor(f.def.dataType).startsWith("jiff-");
            const middleCut = isPhone && !isFieldActive && !neverCut && f.value !== "" && f.linkDisplay === undefined
              && !f.def.isAccountNumber && !form.companyQueries?.[f.def.dataKey];

            return (
              <div
                key={f.def.dataKey}
                data-active={isFieldActive || undefined}
                data-editable={!fieldReadOnly ? "true" : undefined}
                data-bool-inline={inlinePhoneBoolean ? "true" : undefined}
                data-line-selected={(!isPhone && selected && selection?.kind === "lines") || undefined}
                data-number={(isPhone && numberValue) || undefined}
                data-problem={isPhone && shownDiagnostic ? (f.diagnosticLevel === "warning" ? "warning" : "error") : undefined}
                onClick={(event) => {
                  if ((isPhone || coarsePointer()) && event.target instanceof Element && event.target.closest("button, a[href]")) return;
                  // The label column has no room for an Info button, so the focused field's label opens its details.
                  if (isPhone && isFieldActive && event.target instanceof Element && event.target.closest(".record-field-label")) {
                    onOpenFieldInfo(f.index);
                    return;
                  }
                  if (isPhone && fieldReadOnly) {
                    onOpenFieldInfo(f.index);
                    return;
                  }
                  if (editing && fieldEditing !== null && (f.def.isComputed || f.filterLocked)) return;
                  if (!editing && !fieldReadOnly && (isPhone || (coarsePointer() && event.target instanceof Element && !!event.target.closest(".record-field-value")))) {
                    openedByTapRef.current = f.index;
                    if (onEditFieldByTouch(f)) return;
                  }
                  const switchField = () => {
                    if (fieldEditing !== null && fieldEditing !== f.index) onFinishFieldEdit();
                    onSetActive(f.index);
                    onSetStatusHint("");
                    if (editing) {
                      if (isPhone || coarsePointer()) openedByTapRef.current = f.index;
                      onBeginFieldEdit(f);
                    }
                  };
                  // Switching fields on phones/touch focuses the next editor inside the tap so the keyboard stays up.
                  if (editing && fieldEditing !== f.index && (isPhone || coarsePointer())) flushSync(switchField);
                  else switchField();
                }}
                onDoubleClick={(event) => {
                  if (isPhone || editing || viewingSavedVersion) return;
                  if (event.target instanceof Element && event.target.closest("button, a[href]")) return;
                  if (fieldReadOnly) {
                    onSetStatusHint(tr("record-read-only-hint"));
                    return;
                  }
                  if (onEnterEditAtField) onEnterEditAtField(f.index);
                }}
                className="record-field-row group"
              >
                <div
                  ref={isFieldActive ? activeLabelRef : undefined}
                  className="record-field-label"
                  role={isPhone && isFieldActive ? "button" : undefined}
                  aria-label={isPhone && isFieldActive ? tr("field-inspector-details-title", { column: f.def.originalDisplayName }) : undefined}
                >
                  <span className="record-field-name min-w-0 truncate" title={f.def.originalDisplayName}>
                    {f.def.originalDisplayName}
                  </span>
                  {(isRequired || isConditionallyRequired) && (
                    <span
                      className={`-ml-0.5 shrink-0 font-normal ${isConditionallyRequired ? "cursor-help opacity-65" : ""}`}
                      title={requiredTitle}
                      aria-label={requiredTitle}
                    >
                      *
                    </span>
                  )}
                  {/* A phone label is one line, so its notes show only on the focused field, where it wraps. */}
                  {fieldTag && (!isPhone || isFieldActive) && <FieldOriginIcon tag={fieldTag} />}
                  {hasVisibleScriptOverride(override) && (!isPhone || isFieldActive) && (
                    <span className="shrink-0 text-xs text-warning-text" title={tr("record-script-override-detail", { expected: override!.expected!, actual: override!.actual ?? f.value })}>
                      {tr("record-script-override")}
                    </span>
                  )}
                  {canResetOverride(f) && (!isPhone || isFieldActive) && (
                    <button
                      type="button"
                      className="shrink-0 text-xs underline"
                      disabled={busy}
                      onClick={(event) => {
                        event.stopPropagation();
                        onResetOverride(f.index);
                      }}
                    >
                      {f.def.linkedValue?.overridable ? tr("record-copied-reset") : tr("record-script-reset")}
                    </button>
                  )}
                  {/* Marks that come and go while editing sit in the label's right padding, so the label column never changes width. */}
                  {(f.modified || (shownDiagnostic && !isPhone)) && (
                    <span className="record-field-marks">
                      {f.modified && (
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning"
                          title={tr("gui-modified")}
                        />
                      )}
                      {/* Phones mark a problem inside the value box and spell it out below the value. */}
                      {shownDiagnostic && !isPhone && (
                        <Tooltip delayDuration={0}>
                          <TooltipTrigger asChild>
                            <span className="inline-flex h-4 w-4 shrink-0 cursor-help items-center justify-center rounded hover:bg-muted">
                              {f.diagnosticLevel === "warning" ? <TriangleAlert className="h-3.5 w-3.5 text-warning-text" /> : <CircleAlert className="h-3.5 w-3.5 text-destructive-text" />}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent
                            side="right"
                            className="max-w-[min(320px,calc(100vw-1rem))] whitespace-pre-wrap break-words text-xs"
                          >
                            {f.diagnostic}
                          </TooltipContent>
                        </Tooltip>
                      )}
                    </span>
                  )}
                </div>

                <div className="record-field-value">
                  {fieldEditing === f.index && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && f.def.catalogReference ? (
                    <div data-record-field-editor>
                      <CatalogReferenceInput
                        value={f.value}
                        choices={catalogReferenceChoices(pricingCatalog.tables, f.def.catalogReference)}
                        onChange={(value) => onUpdateField(f.def.dataKey, value)}
                        label={f.def.originalDisplayName}
                        loading={pricingCatalog.loading}
                        error={pricingCatalog.error}
                        onRefresh={pricingCatalog.refresh}
                        onPopupKeyDown={onFieldChoiceKeyDown}
                        defaultOpen={(isPhone || touch) && openedByTapRef.current === f.index}
                      />
                    </div>
                  ) : fieldEditing === f.index && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && revaluationChoices[f.def.dataType] ? (
                    <Select
                      value={`choice:${f.value}`}
                      defaultOpen={(isPhone || touch) && openedByTapRef.current === f.index}
                      onOpenChange={(open) => { if (!open && openedByTapRef.current === f.index) openedByTapRef.current = null; }}
                      onValueChange={(value) => onUpdateField(f.def.dataKey, value.slice("choice:".length))}
                    >
                      <SelectTrigger
                        className="w-full min-w-0"
                        aria-label={f.def.originalDisplayName}
                        autoFocus
                        data-record-field-editor
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent position="popper" onKeyDown={onFieldChoiceKeyDown}>
                        {revaluationChoices[f.def.dataType].map((choice) => (
                          <SelectItem key={choice.value} value={`choice:${choice.value}`}>
                            {tr(choice.labelKey)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : fieldEditing === f.index && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && f.choices ? (
                    <Select
                      value={`choice:${f.value}`}
                      defaultOpen={(isPhone || touch) && openedByTapRef.current === f.index}
                      onOpenChange={(open) => { if (!open && openedByTapRef.current === f.index) openedByTapRef.current = null; }}
                      onValueChange={(value) => onUpdateField(f.def.dataKey, value.slice("choice:".length))}
                    >
                      <SelectTrigger className="w-full min-w-0" aria-label={f.def.originalDisplayName} autoFocus data-record-field-editor>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent position="popper" onKeyDown={onFieldChoiceKeyDown}>
                        {!f.choices.includes(f.value) && <SelectItem value={`choice:${f.value}`} disabled>{f.value || "—"}</SelectItem>}
                        {f.choices.map((value) => <SelectItem key={value} value={`choice:${value}`}>{f.def.dataType === "exchange_rate_mode" ? rateModeLabel(value) : value || "—"}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  ) : fieldEditing === f.index && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && f.def.isAccountNumber ? (
                    <div className="flex min-w-0 items-center gap-1.5" data-record-field-editor>
                      <AccountNumberInput
                        profile={profile}
                        value={f.value}
                        onChange={(value) => onUpdateField(f.def.dataKey, value)}
                        placeholder={f.def.originalDisplayName}
                        autoFocus
                        problem={problem}
                      />
                    </div>
                  ) : fieldEditing === f.index && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && f.def.isLink ? (
                    <div className="flex min-w-0 items-center gap-1.5" data-record-field-editor>
                      {isCompanyTable(f.def.linkTargetTable) ? (
                        <CompanyInput
                          key={`${authServerId}:${authUserId}:${bufferKey}:${form.id}:${f.def.dataKey}`}
                          active={isFieldActive}
                          directory={companyFieldDirectory(form, f.def.dataKey)}
                          problem={problem}
                          profile={form.ownerProfile}
                          query={form.companyQueries?.[f.def.dataKey]}
                          selectedDisplay={f.linkDisplay ?? f.value}
                          onQuery={(query) => onUpdateCompanyQuery(f.def.dataKey, query)}
                          onSelect={(id) => onUpdateLinkField(f.index, id, [])}
                          onCreate={onOpenCompanyCreate}
                        />
                      ) : (
                        <RecordLinkInput
                          profile={profile}
                          targetTable={f.def.linkTargetTable!}
                          displayColumns={f.def.linkDisplayColumns ?? []}
                          selected={!!f.value}
                          selectedDisplay={f.linkDisplay ?? ""}
                          onClearSelection={() => onUpdateField(f.def.dataKey, "")}
                          onSelect={(id, displayValues) => { delete typedLinkQueries.current[f.def.dataKey]; onUpdateLinkField(f.index, id, displayValues); }}
                          onQueryChange={(text) => { typedLinkQueries.current[f.def.dataKey] = text; }}
                          placeholder={f.def.originalDisplayName}
                          autoFocus
                          problem={problem}
                          isPhone={isPhone}
                          onOpenPicker={(query) => onOpenLinkPicker(f.def.dataKey, f.def.linkTargetTable!, query)}
                        />
                      )}
                      {f.def.linkTargetTable && !isCompanyTable(f.def.linkTargetTable) && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-6 shrink-0 max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                          onClick={() => onOpenLinkPicker(f.def.dataKey, f.def.linkTargetTable!, f.value ? "" : typedLinkQueries.current[f.def.dataKey]?.trim() ?? "")}
                        >
                          {tr("gui-pick")}
                        </Button>
                      )}
                    </div>
                  ) : fieldEditing === f.index && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && !f.isBoolean ? (
                    <div className="space-y-1.5" data-record-field-editor>
                      {(isPhone || touch) && temporalInputType(f.def.dataType) === "date" ? (
                        <DatePicker
                          id={`record-field-${bufferKey}-${f.def.dataKey}`}
                          label={f.def.originalDisplayName}
                          value={f.value}
                          onValueChange={(value) => {
                            onUpdateField(f.def.dataKey, value);
                            onFillTodayWord(f.def.dataKey, value);
                          }}
                          inputClassName="h-7 text-sm md:text-sm"
                          inputProps={{ ...mobileInputProps(f.def), autoFocus: isFieldActive }}
                        />
                      ) : multilineEditor(f) ? (
                        <Textarea
                          value={f.value}
                          onChange={(e) => onUpdateField(f.def.dataKey, e.target.value)}
                          placeholder={f.def.originalDisplayName}
                          rows={3}
                          className="max-h-[40dvh] text-sm md:text-sm"
                          autoFocus={isFieldActive}
                        />
                      ) : isPhone && !neverCut && !f.def.dataType.toLowerCase().includes("password") ? (
                        // Wraps instead of scrolling sideways, so the focused field shows its whole value while typing.
                        <WrappingInput
                          {...mobileInputProps(f.def)}
                          value={f.value}
                          onValueChange={(value) => onUpdateField(f.def.dataKey, value)}
                          placeholder={f.def.originalDisplayName}
                          aria-label={f.def.originalDisplayName}
                          autoFocus={isFieldActive}
                        />
                      ) : (
                        <Input
                          {...(isPhone || touch ? mobileInputProps(f.def) : {})}
                          value={f.value}
                          onChange={(e) => {
                            onUpdateField(f.def.dataKey, e.target.value);
                            if (temporalInputType(f.def.dataType) === "date") onFillTodayWord(f.def.dataKey, e.target.value);
                          }}
                          placeholder={f.def.originalDisplayName}
                          className="h-7 text-sm md:text-sm"
                          type={temporalInputType(f.def.dataType) ?? (f.def.dataType.toLowerCase().includes("decimal") || f.def.dataType.toLowerCase().includes("numeric")
                            ? "text"
                            : f.def.dataType.toLowerCase().includes("password") ? "password" : "text")}
                          autoFocus={isFieldActive}
                        />
                      )}
                    </div>
                  ) : (inlinePhoneBoolean || (fieldEditing === f.index && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && f.isBoolean)) ? (
                    <div className={`flex gap-1.5 ${inlinePhoneBoolean ? "record-phone-bool-group" : ""}`} data-record-field-editor={fieldEditing === f.index && editing ? "" : undefined}>
                      <Button
                        type="button"
                        autoFocus={!isPhone && fieldEditing === f.index && editing && f.value !== "false"}
                        size="sm"
                        className={inlinePhoneBoolean ? "min-h-11 flex-1" : "h-7 [@media(pointer:coarse)]:min-h-10"}
                        variant={f.value === "true" ? "default" : "outline"}
                        disabled={busy}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (inlinePhoneBoolean) onSetBooleanFieldDirectly(f, "true");
                          else onUpdateField(f.def.dataKey, "true");
                        }}
                      >
                        {tr("common-yes")}
                      </Button>
                      <Button
                        type="button"
                        autoFocus={!isPhone && fieldEditing === f.index && editing && f.value === "false"}
                        size="sm"
                        className={inlinePhoneBoolean ? "min-h-11 flex-1" : "h-7 [@media(pointer:coarse)]:min-h-10"}
                        variant={f.value === "false" ? "default" : "outline"}
                        disabled={busy}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (inlinePhoneBoolean) onSetBooleanFieldDirectly(f, "false");
                          else onUpdateField(f.def.dataKey, "false");
                        }}
                      >
                        {tr("common-no")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className={inlinePhoneBoolean ? "min-h-11" : "h-7 [@media(pointer:coarse)]:min-h-10"}
                        disabled={busy}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (inlinePhoneBoolean) onSetBooleanFieldDirectly(f, "");
                          else onUpdateField(f.def.dataKey, "");
                        }}
                      >
                        {tr("grants-clear")}
                      </Button>
                    </div>
                  ) : viewingSavedVersion && f.def.childReference && !f.value ? (
                    <span className="text-sm text-muted-foreground">{tr("ui-unavailable")}</span>
                  ) : !isPhone && (f.def.isLink || (f.def.childReference && form.id)) ? (
                    <div className="flex min-w-0 items-center gap-1.5">
                      {(f.linkDisplay || f.value || f.def.childReference) ? (
                        <button
                          type="button"
                          tabIndex={isFieldActive ? (editing ? -1 : undefined) : -1}
                          title={f.linkDisplay ?? f.displayValue}
                          onClick={(event) => {
                            event.stopPropagation();
                            onGoToDefinition(f);
                          }}
                          className="inline-flex h-6 max-w-full cursor-pointer items-center gap-1.5 rounded-md border bg-secondary px-2 text-sm text-secondary-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <span className="min-w-0 truncate">
                            {form.companyQueries?.[f.def.dataKey] || f.linkDisplay || (f.value === "" && f.displayValue === "—" ? tr("gui-open") : f.displayValue)}
                          </span>
                          <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                        </button>
                      ) : (
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                          <span className="record-field-text min-w-0 flex-1 truncate text-sm">{"\u00a0"}</span>
                          <Button
                            type="button"
                            tabIndex={isFieldActive ? (editing ? -1 : undefined) : -1}
                            aria-hidden={!isFieldActive && !touch}
                            aria-label={tr("gui-open")}
                            title={tr("gui-open")}
                            variant="outline"
                            size="icon-sm"
                            className={`h-6 w-6 shrink-0 p-0 ${isFieldActive || touch ? "" : "invisible pointer-events-none"}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              onGoToDefinition(f);
                            }}
                          >
                            <ExternalLink className="h-[14px] w-[14px]" />
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className={f.def.isLink || f.def.childReference ? "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5" : "flex min-w-0 items-center"}>
                      <div
                        className="record-field-text min-w-0 flex-1 truncate text-sm"
                        data-never-cut={(isPhone && neverCut) || undefined}
                        title={f.def.isAccountNumber ? undefined : f.linkDisplay ?? f.displayValue}
                      >
                        {middleCut ? <MiddleEllipsis text={f.displayValue} /> : canvasText ?? (f.def.isAccountNumber && f.value ? <AccountNumber value={f.value} /> : form.companyQueries?.[f.def.dataKey] || (f.linkDisplay ?? (isEmptyEditableOnPhone ? <span className="record-field-placeholder text-muted-foreground">{f.def.originalDisplayName}</span> : (f.value === "" && f.displayValue === "—" ? "\u00a0" : f.displayValue))))}
                      </div>
                      {(f.def.isLink || (f.def.childReference && form.id)) && (
                        <Button
                          type="button"
                          tabIndex={isFieldActive ? (editing ? -1 : undefined) : -1}
                          aria-hidden={!isFieldActive && !isPhone && !touch}
                          aria-label={tr("gui-open")}
                          title={tr("gui-open")}
                          variant="outline"
                          size="icon-sm"
                          className={`record-field-touch h-6 w-6 shrink-0 p-0 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 ${isFieldActive || isPhone || touch ? "" : "invisible pointer-events-none"}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            onGoToDefinition(f);
                          }}
                        >
                          <ExternalLink className="h-[14px] w-[14px]" />
                        </Button>
                      )}
                    </div>
                  )}
                  {isPhone && shownDiagnostic && (
                    <span className="record-field-problem-icon" aria-hidden="true">
                      {f.diagnosticLevel === "warning" ? <TriangleAlert className="size-4" /> : <CircleAlert className="size-4" />}
                    </span>
                  )}
                </div>
                {/* Phones list every visited field's problem so the whole form can be checked at a glance.
                    Desktop shows the active field's problem in the field hint, so no row opens below it. */}
                {isPhone && problem}
              </div>
            );
          })}
        </div>
      </>
      )
  );
}

export type RecordFieldDetailsProps = {
  isActive: boolean;
  isPhone: boolean;
  busy: boolean;
  form: FormStateShape;
  fieldViews: FieldView[];
  active: number;
  fieldInfo: number | null;
  /** The active field was visited, so its problem is shown. */
  showActiveDiagnostic: boolean;
  newerLinksByColumn: Record<string, NewerLinkedValues>;
  fieldValuesByKey: Record<string, string>;
  fieldLinkDisplayByKey: Record<string, string>;
  modifiedFieldKeys: Set<string>;
  pricing: ReturnType<typeof useRecordPricing>;
  summaryFor: (field: FieldView) => ReturnType<typeof fieldSummaryInfo>;
  canResetOverride: (field: FieldView) => boolean;
  onResetOverride: (index: number) => void;
  onSetFieldInfo: (index: number | null) => void;
  onSelectFieldByKey: (dataKey: string) => void;
  pinnedLinkFields: readonly EffectivePinnedLinkField[];
  uiHelperOwnColumns?: readonly UiHelperOwnColumn[];
  onTogglePinnedLinkField: (linkColumn: string, sourceColumn: string) => void;
  targetFormatter: TargetTableFormatter;
  accountingPeriod?: AccountingPeriodSummary | null;
  accountingDateColumn?: string;
  conversionEvidence?: ConversionEvidenceInfo | null;
  conversionEvidenceLoading?: boolean;
};

export function RecordFieldDetails({
  isActive,
  isPhone,
  busy,
  form,
  fieldViews,
  active,
  fieldInfo,
  showActiveDiagnostic,
  newerLinksByColumn,
  fieldValuesByKey,
  fieldLinkDisplayByKey,
  modifiedFieldKeys,
  pricing,
  summaryFor,
  canResetOverride,
  onResetOverride,
  onSetFieldInfo,
  onSelectFieldByKey,
  pinnedLinkFields,
  uiHelperOwnColumns,
  onTogglePinnedLinkField,
  targetFormatter,
  accountingPeriod,
  accountingDateColumn,
  conversionEvidence,
  conversionEvidenceLoading,
}: RecordFieldDetailsProps) {
  const activeField = fieldViews[active];
  const activeOverride = activeField && form.scriptOverrides?.[activeField.def.dataKey];
  const activeSummary = activeField && summaryFor(activeField);
  const activeNewerLinkColumn = activeField && (activeField.def.isLink ? activeField.def.dataKey : linkedFieldSource(activeField.def)?.linkColumn);
  const activeDiagnostic = !isPhone && showActiveDiagnostic && activeField ? activeField.diagnostic : "";
  const activeLinkedRow = useMemo(
    () => (!isPhone && activeField?.def.isLink ? linkedRowSnapshot(form, activeField.def, targetFormatter) : null),
    [isPhone, form, activeField, targetFormatter],
  );
  const activePinnedColumns = useMemo(() => {
    if (!activeField?.def.isLink) return undefined;
    return new Set(pinnedLinkFields.filter((p) => p.linkColumn === activeField.def.dataKey).map((p) => p.sourceColumn));
  }, [activeField, pinnedLinkFields]);
  const pinnedGroups = useMemo(
    () => (!isPhone && pinnedLinkFields.length > 0 ? pinnedLinkGroups(form, pinnedLinkFields, targetFormatter, fieldLinkDisplayByKey) : []),
    [isPhone, form, pinnedLinkFields, targetFormatter, fieldLinkDisplayByKey],
  );
  const pinnedOwnColumns = useMemo(() => {
    if (isPhone || !uiHelperOwnColumns?.length) return [];
    return uiHelperOwnColumns.flatMap((item) => {
      const view = fieldViews.find((f) => f.def.dataKey === item.column);
      if (view) {
        const display = view.linkDisplay || view.displayValue || view.value;
        return [{ column: item.column, label: item.label || view.def.originalDisplayName, value: display, clickable: true }];
      }
      const hiddenIndex = form.fields.findIndex((f) => f.dataKey === item.column);
      if (hiddenIndex < 0) return [];
      const def = form.fields[hiddenIndex];
      const raw = form.values[hiddenIndex] ?? "";
      const display = raw && targetFormatter.formatField
        ? targetFormatter.formatField(form.tableName, def.dataKey, raw)
        : raw;
      return [{ column: item.column, label: item.label || def.originalDisplayName, value: display, clickable: false }];
    });
  }, [isPhone, uiHelperOwnColumns, fieldViews, form, targetFormatter]);
  const activePeriod = activeField
    ? accountingPeriodForField(form.tableName, activeField.def.dataKey, activeField.value, accountingDateColumn, accountingPeriod)
    : null;

  const infoField = isPhone && fieldInfo !== null ? fieldViews[fieldInfo] : undefined;
  const infoOverride = infoField && form.scriptOverrides?.[infoField.def.dataKey];
  const infoNewerLinkColumn = infoField && (infoField.def.isLink ? infoField.def.dataKey : linkedFieldSource(infoField.def)?.linkColumn);
  const hasPinnedStrip = pinnedGroups.length > 0 || pinnedOwnColumns.length > 0;

  return (
    <>
      {activeField && !isPhone && (activeSummary || activeDiagnostic || hasPinnedStrip) && (
        <div className="record-field-hint">
          {activeDiagnostic && <div className="record-field-diagnostic" data-level={activeField.diagnosticLevel} role="status">{activeDiagnostic}</div>}
          {hasPinnedStrip && (
            <div className="record-pinned-strip">
              {pinnedGroups.map((group) => (
                <span key={group.linkColumn} className="inline-flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    className="inline-flex shrink-0 items-center gap-1 text-muted-foreground hover:text-foreground"
                    title={tr("data-menu-jump-to-link", { column: group.linkLabel })}
                    onClick={() => onSelectFieldByKey(group.linkColumn)}
                  >
                    <Pin className="size-3 shrink-0" aria-hidden />
                    <span className="font-medium">{group.linkLabel}</span>
                    {group.linkDisplay && <span className="max-w-36 truncate font-mono text-foreground/80">· {group.linkDisplay}</span>}
                  </button>
                  {group.entries.map((entry) => (
                    <span key={entry.sourceColumn} className="inline-flex shrink-0 items-center gap-1">
                      <span className="text-muted-foreground">{entry.label || entry.sourceColumn}</span>
                      <span className={`font-mono ${entry.changed ? "text-warning-text" : entry.loading ? "text-muted-foreground" : "text-foreground"}`}>
                        {entry.value || "—"}
                      </span>
                      {!entry.locked && (
                        <button
                          type="button"
                          className="inline-flex size-4 items-center justify-center rounded text-muted-foreground opacity-60 hover:bg-background hover:text-foreground hover:opacity-100"
                          aria-label={tr("data-menu-unpin-field", { column: entry.label || entry.sourceColumn })}
                          title={tr("data-menu-unpin-field", { column: entry.label || entry.sourceColumn })}
                          onClick={() => onTogglePinnedLinkField(group.linkColumn, entry.sourceColumn)}
                        >
                          <PinOff className="size-2.5" aria-hidden />
                        </button>
                      )}
                    </span>
                  ))}
                </span>
              ))}
              {pinnedOwnColumns.map((item) => (
                <span key={`own:${item.column}`} className="inline-flex shrink-0 items-center gap-1">
                  {item.clickable ? (
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-foreground"
                      onClick={() => onSelectFieldByKey(item.column)}
                    >
                      {item.label}
                    </button>
                  ) : (
                    <span className="text-muted-foreground">{item.label}</span>
                  )}
                  <span className="font-mono text-foreground">{item.value || "—"}</span>
                </span>
              ))}
            </div>
          )}
          {activeSummary && <span className="flex min-w-0 max-w-full items-center gap-2">
            <FieldSummary name={activeField.def.originalDisplayName} summary={activeSummary} script={activeField.def.columnInfo?.script?.script} />
            {activeField.facts.length > 0 && (
              <span className="min-w-0 truncate text-xs text-muted-foreground" title={activeField.facts.map(([k, v]) => `${k}: ${v}`).join(" · ")}>
                · {activeField.facts.map(([k, v]) => `${k}: ${v}`).join(" · ")}
              </span>
            )}
            <FieldDetailsPopover
              field={activeField.def}
              fields={form.fields}
              valuesByKey={fieldValuesByKey}
              linkDisplayByKey={fieldLinkDisplayByKey}
              modifiedKeys={modifiedFieldKeys}
              override={hasVisibleScriptOverride(activeOverride) ? activeOverride : null}
              resolvedLink={activeField.def.isLink ? form.resolvedLinks?.[activeField.def.dataKey] ?? null : null}
              linkedRow={activeLinkedRow}
              pinnedColumns={activePinnedColumns}
              onTogglePin={activeField.def.isLink ? (col) => onTogglePinnedLinkField(activeField.def.dataKey, col) : undefined}
              newerLink={activeNewerLinkColumn ? newerLinksByColumn[activeNewerLinkColumn] ?? null : null}
              conversionEvidence={conversionEvidence}
              conversionEvidenceLoading={conversionEvidenceLoading}
              accountingPeriod={activePeriod}
              filterLocked={activeField.filterLocked}
              carry={form.carry}
              facts={activeField.facts}
              onJumpToField={onSelectFieldByKey}
              onResetOverride={canResetOverride(activeField) && !busy ? () => onResetOverride(activeField.index) : undefined}
            />
          </span>}
          {form.id && pricing.bindings.filter((binding) => priceColumn(binding) === activeField.def.dataKey).map((binding) => (
            <PriceDecisionDetails key={binding.id} pricing={pricing} binding={binding} />
          ))}
        </div>
      )}
      {/* Phones hide the hint box above; the field's Info button and problem icon open the same details here. */}
      <Sheet open={isActive && !!infoField} onOpenChange={(open) => { if (!open) onSetFieldInfo(null); }}>
        <SheetContent
          side="bottom"
          aria-describedby={undefined}
          className="record-field-info-sheet gap-3 px-4"
          onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}
        >
          {infoField && (
            <>
              <SheetHeader className="p-0 pt-2 pr-12">
                <SheetTitle className="[overflow-wrap:anywhere]">{infoField.def.originalDisplayName}</SheetTitle>
              </SheetHeader>
              {infoField.diagnostic && (
                <div
                  role="status"
                  data-level={infoField.diagnosticLevel}
                  className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm whitespace-pre-wrap [overflow-wrap:anywhere] ${infoField.diagnosticLevel === "warning" ? "border-warning-text text-warning-text" : "border-destructive-text text-destructive-text"}`}
                >
                  {infoField.diagnosticLevel === "warning" ? <TriangleAlert className="mt-0.5 size-4 shrink-0" /> : <CircleAlert className="mt-0.5 size-4 shrink-0" />}
                  <span className="min-w-0">{infoField.diagnostic}</span>
                </div>
              )}
              <FieldSummary
                name={infoField.def.originalDisplayName}
                summary={summaryFor(infoField)}
                script={infoField.def.columnInfo?.script?.script}
                className="text-sm text-muted-foreground"
              />
              <FieldInspectorCard
                field={infoField.def}
                fields={form.fields}
                valuesByKey={fieldValuesByKey}
                linkDisplayByKey={fieldLinkDisplayByKey}
                modifiedKeys={modifiedFieldKeys}
                override={hasVisibleScriptOverride(infoOverride) ? infoOverride : null}
                resolvedLink={infoField.def.isLink ? form.resolvedLinks?.[infoField.def.dataKey] ?? null : null}
                newerLink={infoNewerLinkColumn ? newerLinksByColumn[infoNewerLinkColumn] ?? null : null}
                filterLocked={infoField.filterLocked}
                carry={form.carry}
                facts={infoField.facts}
                onJumpToField={(dataKey) => { onSetFieldInfo(null); onSelectFieldByKey(dataKey); }}
                onResetOverride={canResetOverride(infoField) && !busy ? () => onResetOverride(infoField.index) : undefined}
              />
              {form.id && pricing.bindings.filter((binding) => priceColumn(binding) === infoField.def.dataKey).map((binding) => (
                <div key={binding.id} className="text-sm text-muted-foreground"><PriceDecisionDetails pricing={pricing} binding={binding} /></div>
              ))}
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
