import { recordsApi } from "@/records/api";
import { useAuth } from "@/auth/store";
import { canEditPosting, postingProtection, type EnumPosting } from "@/records/enumPosting/save";
import { useEffect, useState, useMemo, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MutableRefObject, type RefObject } from "react";
import { flushSync } from "react-dom";
import { CircleAlert, ExternalLink, Lock, SquareFunction, TriangleAlert, Zap, type LucideIcon } from "lucide-react";
import { translate as tr } from "@/i18n";
import { AccountNumber } from "@/modules/accounting/components/AccountNumber";
import { filledBy } from "@/modules/connect_tables/automatic_fields/filledBy";
import { useFollowingConnections } from "@/modules/connect_tables/automatic_fields/useFollowingConnections";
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
import { FieldGuideText } from "@/records/fieldGuide/FieldGuideMenu";
import { fieldGuide } from "@/records/fieldGuide/guide";
import { KeepManualMark, OverridableMark, OverrideMark } from "@/records/overrideReset/OverrideMark";
import { overrideResetReview, valueText } from "@/records/overrideReset/overrideReset";
import { StaleCopyMark } from "@/records/staleCopies/StaleCopyMark";
import type { StaleCopy, StaleCopyAction } from "@/records/staleCopies/staleCopies";
import { OpenBesideButton } from "@/records/panes/OpenBesideButton";
import { besideRecord, isBesideKey } from "@/records/panes/openBeside";
import { useWorkspace } from "@/workspace/store";
import { COMPANY_DIRECTORY_TABLE, companyFieldDirectory, isCompanyTable, type CompanySelection } from "@/records/lib/companies";
import { acceptsOverride, hasManualValue, showsOverride, valueOverridesFromResponse } from "@/records/lib/computedScripts";
import { fieldSummaryInfo, fieldTagInfo, linkedFieldSource, lockedByHint, lockedByText } from "@/records/lib/fieldInfo";
import {
  accountingPeriodForField,
  linkedRowSnapshot,
  type AccountingPeriodSummary,
  type TargetTableFormatter,
} from "@/records/lib/linkedRowInfo";
import type { DataMenuLayout } from "@/records/lib/dataMenu";
import type { NewerLinkedValues } from "@/records/lib/linkVersions";
import { isNumberDataType, mobileInputProps } from "@/records/lib/mobileInput";
import { recordCanvasSegments, type FieldView } from "@/records/lib/recordEditorHelpers";
import { semanticKindFor, storeAccountNumberProblem } from "@/records/lib/semantics";
import type { FormStateShape } from "@/records/lib/state";
import { linkScope } from "@/records/linkScope/linkScope";
import type { FieldValidation } from "@/records/lib/validation";
import type { RecordFormSelection } from "@/records/recordForm";
import { Placeholder } from "@/shared/layout/Placeholder";
import { temporalInputType } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { DatePicker } from "@/shared/ui/date-picker";
import { Input } from "@/shared/ui/input";
import { MiddleEllipsis } from "@/shared/ui/middle-ellipsis";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import { WrappingInput } from "@/shared/ui/wrapping-input";

function recordCanvasText(value: string, cursor: number | null, from: number, to: number) {
  const segments = recordCanvasSegments(value, cursor, from, to);
  if (!segments.length) return "\u00a0";
  return segments.map((segment) => {
    if (segment.kind === "plain") return segment.text;
    if (segment.kind === "selection") return <span key={segment.start} className="record-canvas-selection">{segment.text}</span>;
    // The synthetic end block can use the field's padding. Keep a real line box on an empty last line.
    const afterText = segment.text === "\u00a0" && segment.start > 0 && !/[\r\n]$/.test(value) && segment.start === [...value].length;
    return <span key={segment.start} className={afterText ? "record-canvas-caret absolute" : "record-canvas-caret"}>{segment.text}</span>;
  });
}

export type RecordFormFieldsProps = {
  /** False while the tab is hidden behind another one. */
  tabActive: boolean;
  editedElsewhere?: boolean;
  profile: string;
  bufferKey: string;
  authServerId: string;
  authUserId: string;
  isPhone: boolean;
  touch: boolean;
  coarsePointer: () => boolean;
  busy: boolean;
  editing: boolean;
  recordAccess: { canInsert: boolean; canUpdate: boolean };
  form: FormStateShape;
  fieldViews: FieldView[];
  wide: boolean;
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
  /** Automatic copied fields whose source has another value now. */
  staleCopies?: ReadonlyMap<string, StaleCopy>;
  /** The record has unsaved changes, so a stale copy cannot be settled yet. */
  dirty?: boolean;
  onStaleCopy?: (dataKey: string, action: StaleCopyAction) => void;
  onSetActive: (index: number) => void;
  onSetStatusHint: (hint: string) => void;
  onOpenFieldInfo: (index: number) => void;
  onBeginFieldEdit: (field: FieldView | undefined) => void;
  onFinishFieldEdit: () => void;
  onEditFieldByTouch: (field: FieldView) => boolean;
  onSetBooleanFieldDirectly: (field: FieldView, value: string) => void;
  onPostOption: (field: FieldView, option: string | null) => void;
  onFieldChoiceKeyDown: (event: ReactKeyboardEvent) => void;
  onUpdateField: (dataKey: string, value: string, pin?: boolean) => void;
  onFillTodayWord: (dataKey: string, text: string) => void;
  onUpdateCompanyQuery: (dataKey: string, query: string) => void;
  onUpdateLinkField: (fieldIndex: number, id: string, displayValues: string[], company?: CompanySelection) => void;
  onOpenCompanyCreate: () => void;
  /** The picker opened by `onOpenLinkPicker` is shown. */
  linkPickerOpen: boolean;
  onOpenLinkPicker: (dataKey: string, targetTable: string, query?: string) => void;
  onGoToDefinition: (field: FieldView) => void;
  onEnterEditAtField?: (index: number) => void;
};

export function RecordFormFields({
  tabActive,
  editedElsewhere = false,
  profile,
  bufferKey,
  authServerId,
  authUserId,
  isPhone,
  touch,
  coarsePointer,
  busy,
  editing,
  recordAccess,
  form,
  fieldViews,
  wide,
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
  staleCopies,
  dirty = false,
  onStaleCopy,
  onSetActive,
  onSetStatusHint,
  onOpenFieldInfo,
  onBeginFieldEdit,
  onFinishFieldEdit,
  onEditFieldByTouch,
  onSetBooleanFieldDirectly,
  onPostOption,
  onFieldChoiceKeyDown,
  onUpdateField,
  onFillTodayWord,
  onUpdateCompanyQuery,
  onUpdateLinkField,
  onOpenCompanyCreate,
  linkPickerOpen,
  onOpenLinkPicker,
  onGoToDefinition,
  onEnterEditAtField,
}: RecordFormFieldsProps) {
  // What was last typed into each link field, so Pick… searches for it like the list's own last row does.
  const permissions = useAuth(state => state.permissions);
  const typedLinkQueries = useRef<Record<string, string>>({});
  const following = useFollowingConnections(tabActive && !isPhone && form.fields.some((field) => field.childReference));

  return (
    fieldViews.length === 0 ? (
      <Placeholder>
        {busy ? tr("common-loading") : tr("msg-no-fields")}
      </Placeholder>
    ) : (
        <div
          ref={recordFieldsRef}
          className="record-fields"
          data-wide={wide || undefined}
          style={{ "--record-rows": Math.ceil(fieldViews.length / 2) } as CSSProperties}
        >
          {fieldViews.map((f) => {
            const isFieldActive = f.index === active;
            const manual = overrideResetReview(form, f.index, { pricingTables: pricingCatalog.tables, linkDisplay: f.linkDisplay });
            const posting = form.id && !editedElsewhere && f.def.enumPosting
              && canEditPosting(permissions, profile, f.def.enumPosting) ? f.def.enumPosting : undefined;
            const choices = posting?.options ?? f.choices;
            const label = (state: string) => posting?.choices?.find(c => c.state === state)?.value ?? (state || "—");
            const protection = postingProtection(posting, f.value);
            const selected = selection !== null && f.index >= firstSelectedField && f.index <= lastSelectedField;
            const fieldReadOnly = editedElsewhere || f.def.isComputed || f.filterLocked || !!f.def.childReference
              || (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert);
            const editingField = isFieldActive && editing && fieldEditing === f.index && !fieldReadOnly;
            const overridable = !manual && !fieldReadOnly && acceptsOverride(f.def);
            const choiceGuide = choices && (posting || editingField) ? fieldGuide(f.def) : null;
            const offersKeepManual = overridable && editing && isFieldActive && !f.def.linkedValue?.overridable;
            const stale = overridable ? staleCopies?.get(f.def.dataKey) : undefined;
            const inlinePhoneBoolean = isPhone && !fieldReadOnly && f.isBoolean;
            const linkedTarget = !isPhone && f.def.isLink && f.def.linkTargetTable && !f.def.childReference && !form.companyQueries?.[f.def.dataKey]
              ? besideRecord(form.profileName, f.def.linkTargetTable, form.values[f.index]) : null;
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
            const fieldTag = fieldTagInfo(f.def, { overridden: !!manual, stale: staleLinkColumns.has(f.def.dataKey) });
            const showCalculation = !isPhone && !f.def.isLink && !f.def.childReference && fieldTag?.kind === "script-strict";
            const filling = !isPhone && f.def.childReference ? filledBy(following, f.def.childReference) : [];
            const automaticMark = filling.length > 0
              && <ValueMark icon={Zap} title={tr("record-filled-by", { names: filling.join(", ") })}>{tr("record-posted-automatically")}</ValueMark>;
            const lockedMark = !isPhone && f.lockedBy !== undefined
              && <ValueMark icon={Lock} title={lockedByHint(f.lockedBy)}>{lockedByText(f.lockedBy)}</ValueMark>;
            const validation = fieldValidations[f.index];
            const requiredBy = validation?.required_by ?? [];
            const isRequired = Boolean(validation?.required);
            const isConditionallyRequired = !isRequired && requiredBy.length > 0;
            const requiredTitle = requiredBy.length > 0
              ? tr("field-rule-required-by", { columns: requiredBy.join(", ") })
              : isRequired
                ? tr("field-rule-required")
                : undefined;
            const isEmptyEditableOnPhone = isPhone && !fieldReadOnly && !f.value && !f.linkDisplay && !form.companyQueries?.[f.def.dataKey];
            // Amounts and dates are never cut, since a hidden digit reads as a different value. They wrap instead.
            const numberValue = isNumberDataType(f.def.dataType);
            const neverCut = !f.def.isLink && (numberValue || semanticKindFor(f.def.dataType).startsWith("jiff-"));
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
                  if (isPhone || editing) return;
                  if (event.target instanceof Element && event.target.closest("button, a[href]")) return;
                  if (fieldReadOnly) {
                    onSetStatusHint(f.lockedBy === undefined ? tr("record-read-only-hint") : lockedByHint(f.lockedBy));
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
                  {fieldTag && !showCalculation && (!isPhone || isFieldActive) && <FieldOriginIcon tag={fieldTag} />}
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
                            className="record-text max-w-[min(320px,calc(100vw-1rem))] whitespace-pre-wrap break-words text-xs"
                          >
                            {f.diagnostic}
                          </TooltipContent>
                        </Tooltip>
                      )}
                    </span>
                  )}
                </div>

                <div className="record-field-value" data-override={!!manual || overridable || undefined}>
                  {editingField && f.def.catalogReference ? (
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
                  ) : editingField && revaluationChoices[f.def.dataType] ? (
                    <Select
                      value={`choice:${f.value}`}
                      defaultOpen={(isPhone || touch) && openedByTapRef.current === f.index}
                      onOpenChange={(open) => { if (!open && openedByTapRef.current === f.index) openedByTapRef.current = null; }}
                      onValueChange={(value) => onUpdateField(f.def.dataKey, value.slice("choice:".length))}
                    >
                      <SelectTrigger
                        className="w-full min-w-0"
                        aria-label={f.def.originalDisplayName}
                        autoFocus={tabActive}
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
                  ) : choices && (posting || editingField) ? (
                    <div className="flex min-w-0 flex-wrap items-center gap-y-1">
                    <Select
                      value={`choice:${f.value}`}
                      disabled={!!posting && (busy || protection === "closed")}
                      defaultOpen={!posting && (isPhone || touch) && openedByTapRef.current === f.index}
                      onOpenChange={(open) => { if (!open && openedByTapRef.current === f.index) openedByTapRef.current = null; }}
                      onValueChange={(value) => {
                        const option = value.slice("choice:".length);
                        if (posting) onPostOption(f, option);
                        else onUpdateField(f.def.dataKey, option);
                      }}
                    >
                      <SelectTrigger className={`min-w-0 ${isPhone ? "w-full" : "flex-1 basis-32"}`} aria-label={f.def.originalDisplayName} autoFocus={tabActive && !posting} data-record-field-editor>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent position="popper" onKeyDown={onFieldChoiceKeyDown} footer={choiceGuide && <FieldGuideText guide={choiceGuide} />}>
                        {!choices.includes(f.value) && <SelectItem value={`choice:${f.value}`} disabled>{label(f.value)}</SelectItem>}
                        {choices.map((value) => <SelectItem key={value} value={`choice:${value}`}>{label(value)}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    {posting?.overridable && form.id && !protection && (
                      <PostingMode key={JSON.stringify([profile, form.id, posting.table, posting.value])} profile={profile} id={form.id} posting={posting} busy={busy} isPhone={isPhone}
                        reset={() => onPostOption(f, null)} />
                    )}
                    </div>
                  ) : editingField && f.def.isAccountNumber ? (
                    <div className="flex min-w-0 items-center gap-1.5" data-record-field-editor>
                      <AccountNumberInput
                        wrapText
                        profile={profile}
                        value={f.value}
                        onChange={(value) => onUpdateField(f.def.dataKey, value)}
                        placeholder={f.def.originalDisplayName}
                        autoFocus={tabActive}
                        onProblem={storeAccountNumberProblem}
                      />
                    </div>
                  ) : editingField && f.def.isLink ? (
                    <div className="flex min-w-0 items-center gap-1.5" data-record-field-editor>
                      {isCompanyTable(f.def.linkTargetTable) ? (
                        <CompanyInput
                          key={`${authServerId}:${authUserId}:${bufferKey}:${form.id}:${f.def.dataKey}`}
                          // A hidden tab asks for nothing. Coming back asks again, as companies may have changed meanwhile.
                          active={isFieldActive && tabActive}
                          picking={linkPickerOpen}
                          directory={companyFieldDirectory(form, f.def.dataKey)}
                          profile={form.ownerProfile}
                          value={f.value}
                          query={form.companyQueries?.[f.def.dataKey]}
                          selectedDisplay={f.linkDisplay ?? f.value}
                          onQuery={(query) => onUpdateCompanyQuery(f.def.dataKey, query)}
                          onSelect={company => onUpdateLinkField(f.index, company.id, [], company)}
                          onCreate={onOpenCompanyCreate}
                        />
                      ) : (
                        <RecordLinkInput
                          wrapText
                          profile={profile}
                          targetTable={f.def.linkTargetTable!}
                          displayColumns={f.def.linkDisplayColumns ?? []}
                          scope={linkScope(form, f.def.dataKey)}
                          selected={!!f.value}
                          selectedDisplay={f.linkDisplay ?? ""}
                          onClearSelection={() => onUpdateField(f.def.dataKey, "")}
                          onSelect={(id, displayValues) => { delete typedLinkQueries.current[f.def.dataKey]; onUpdateLinkField(f.index, id, displayValues); }}
                          onQueryChange={(text) => { typedLinkQueries.current[f.def.dataKey] = text; }}
                          placeholder={f.def.originalDisplayName}
                          autoFocus={tabActive}
                          isPhone={isPhone}
                          onOpenPicker={(query) => onOpenLinkPicker(f.def.dataKey, f.def.linkTargetTable!, query)}
                        />
                      )}
                      {f.def.linkTargetTable && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-6 shrink-0 max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                          onClick={() => {
                            const typed = isCompanyTable(f.def.linkTargetTable) ? form.companyQueries?.[f.def.dataKey] : typedLinkQueries.current[f.def.dataKey];
                            onOpenLinkPicker(f.def.dataKey, f.def.linkTargetTable!, f.value ? "" : typed?.trim() ?? "");
                          }}
                        >
                          {tr("gui-pick")}
                        </Button>
                      )}
                    </div>
                  ) : editingField && !f.isBoolean ? (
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
                          inputProps={{ ...mobileInputProps(f.def), autoFocus: tabActive && isFieldActive }}
                        />
                      ) : !temporalInputType(f.def.dataType) && !f.def.dataType.toLowerCase().includes("password") ? (
                        <WrappingInput
                          {...(isPhone || touch ? mobileInputProps(f.def) : {})}
                          multiline={multilineEditor(f)}
                          className="text-sm"
                          value={f.value}
                          onValueChange={(value) => onUpdateField(f.def.dataKey, value)}
                          placeholder={f.def.originalDisplayName}
                          aria-label={f.def.originalDisplayName}
                          autoFocus={tabActive && isFieldActive}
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
                          type={temporalInputType(f.def.dataType) ?? "password"}
                          autoFocus={tabActive && isFieldActive}
                        />
                      )}
                    </div>
                  ) : (inlinePhoneBoolean || (editingField && f.isBoolean)) ? (
                    <div className={`flex gap-1.5 ${inlinePhoneBoolean ? "record-phone-bool-group" : ""}`} data-record-field-editor={editingField ? "" : undefined}>
                      <Button
                        type="button"
                        autoFocus={tabActive && !isPhone && editingField && f.value !== "false"}
                        size="sm"
                        className={inlinePhoneBoolean ? "min-h-11 flex-1" : "h-7 [@media(pointer:coarse)]:min-h-10"}
                        reserveBorder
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
                        autoFocus={tabActive && !isPhone && editingField && f.value === "false"}
                        size="sm"
                        className={inlinePhoneBoolean ? "min-h-11 flex-1" : "h-7 [@media(pointer:coarse)]:min-h-10"}
                        reserveBorder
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
                  ) : !isPhone && (f.def.isLink || (f.def.childReference && form.id)) ? (
                    <div className="flex min-w-0 items-center justify-between gap-1.5">
                      {(f.linkDisplay || f.value || f.def.childReference) ? (
                        <button
                          type="button"
                          tabIndex={isFieldActive ? (editing ? -1 : undefined) : -1}
                          title={f.linkDisplay ?? f.displayValue}
                          onClick={(event) => {
                            event.stopPropagation();
                            if (event.altKey && linkedTarget) useWorkspace.getState().openRecordBeside(linkedTarget);
                            else onGoToDefinition(f);
                          }}
                          onKeyDown={(event) => {
                            if (!linkedTarget || !isBesideKey(event)) return;
                            event.preventDefault();
                            if (!event.repeat) useWorkspace.getState().openRecordBeside(linkedTarget);
                          }}
                          className="record-field-link inline-flex h-6 min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-md border bg-secondary px-2 text-left text-sm text-secondary-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <span className="record-field-text min-w-0 truncate">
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
                      {linkedTarget && <OpenBesideButton target={linkedTarget} label={f.def.originalDisplayName} disabled={busy} tabIndex={isFieldActive && !editing ? 0 : -1} />}
                      {automaticMark}
                      {lockedMark}
                    </div>
                  ) : (
                    <div className={(f.def.isLink || f.def.childReference) && !automaticMark && !lockedMark ? "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5" : "flex min-w-0 items-center"}>
                      <div
                        className="record-field-text relative min-w-0 flex-1 truncate text-sm"
                        data-never-cut={neverCut || undefined}
                        title={f.def.isAccountNumber ? undefined : f.linkDisplay ?? f.displayValue}
                      >
                        {middleCut ? <MiddleEllipsis text={f.displayValue} /> : canvasText ?? (f.def.isAccountNumber && f.value ? <AccountNumber value={f.value} /> : form.companyQueries?.[f.def.dataKey] || (f.linkDisplay ?? (isEmptyEditableOnPhone ? <span className="record-field-placeholder text-muted-foreground">{f.def.originalDisplayName}</span> : (f.value === "" && f.displayValue === "—" ? "\u00a0" : f.displayValue))))}
                      </div>
                      {showCalculation && <ValueMark icon={SquareFunction} title={fieldTag.title}>{tr("record-calculated")}</ValueMark>}
                      {automaticMark}
                      {lockedMark}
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
                  {/* Phones have no hover, so only the focused field makes room for the button. */}
                  {manual && (
                    <OverrideMark
                      review={manual}
                      active={isFieldActive}
                      busy={busy}
                      onReset={!editedElsewhere && canResetOverride(f) && (!isPhone || isFieldActive) ? () => onResetOverride(f.index) : undefined}
                    />
                  )}
                  {offersKeepManual && <KeepManualMark busy={busy} onKeep={() => onUpdateField(f.def.dataKey, f.value, true)} />}
                  {stale && (
                    <StaleCopyMark
                      name={f.def.originalDisplayName}
                      saved={valueText(form, f.def, stale.saved, { pricingTables: pricingCatalog.tables })}
                      latest={valueText(form, f.def, stale.latest, { pricingTables: pricingCatalog.tables })}
                      active={isFieldActive}
                      busy={busy}
                      unsaved={dirty}
                      onChoose={onStaleCopy && (!isPhone || isFieldActive) ? (action) => onStaleCopy(f.def.dataKey, action) : undefined}
                    />
                  )}
                  {overridable && !stale && !offersKeepManual && <OverridableMark />}
                  {isPhone && shownDiagnostic && (
                    <span className="record-field-problem-icon" aria-hidden="true">
                      {f.diagnosticLevel === "warning" ? <TriangleAlert className="size-4" /> : <CircleAlert className="size-4" />}
                    </span>
                  )}
                </div>
                {/* Phones list every visited field's problem so the whole form can be checked at a glance.
                    Desktop shows the active field's problem in the field hint, so no row opens below it.
                    Suggestion lists never show it: they only lie over it. */}
                {isPhone && shownDiagnostic && <div className="record-field-diagnostic" data-level={f.diagnosticLevel} role="status">{shownDiagnostic}</div>}
              </div>
            );
          })}
        </div>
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
  /** Copied fields that already hold the latest value of their source. */
  currentCopies?: ReadonlySet<string>;
  fieldValuesByKey: Record<string, string>;
  fieldLinkDisplayByKey: Record<string, string>;
  modifiedFieldKeys: Set<string>;
  pricing: ReturnType<typeof useRecordPricing>;
  summaryFor: (field: FieldView) => ReturnType<typeof fieldSummaryInfo>;
  canResetOverride: (field: FieldView) => boolean;
  onResetOverride: (index: number) => void;
  onSetFieldInfo: (index: number | null) => void;
  onSelectFieldByKey: (dataKey: string) => void;
  dataMenu?: DataMenuLayout;
  targetFormatter: TargetTableFormatter;
  accountingPeriod?: AccountingPeriodSummary | null;
  accountingDateColumn?: string;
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
  currentCopies,
  fieldValuesByKey,
  fieldLinkDisplayByKey,
  modifiedFieldKeys,
  pricing,
  summaryFor,
  canResetOverride,
  onResetOverride,
  onSetFieldInfo,
  onSelectFieldByKey,
  dataMenu,
  targetFormatter,
  accountingPeriod,
  accountingDateColumn,
}: RecordFieldDetailsProps) {
  const activeField = fieldViews[active];
  const activeOverride = activeField && form.valueOverrides?.[activeField.def.dataKey];
  const activeSummary = activeField && summaryFor(activeField);
  const currency = activeField?.def.columnInfo?.fixed_currency;
  const rules = activeField?.def.columnInfo?.validation;
  const showNote = activeSummary?.kind !== "plain" || activeField?.filterLocked || rules?.locked || rules?.required || rules?.required_by.length;
  const context = [
    currency,
    activeSummary?.kind !== "plain" && activeSummary?.kindText,
    showNote && activeSummary?.note,
  ].filter(Boolean).join(" · ");
  const activeNewerLinkColumn = activeField && !currentCopies?.has(activeField.def.dataKey) && (activeField.def.isLink ? activeField.def.dataKey : linkedFieldSource(activeField.def)?.linkColumn);
  const activeDiagnostic = !isPhone && showActiveDiagnostic && activeField ? activeField.diagnostic : "";
  const activeLinkedRow = useMemo(
    () => (!isPhone && activeField?.def.isLink ? linkedRowSnapshot(form, activeField.def, targetFormatter) : null),
    [isPhone, form, activeField, targetFormatter],
  );
  const activePeriod = activeField
    ? accountingPeriodForField(form.tableName, activeField.def.dataKey, activeField.value, accountingDateColumn, accountingPeriod)
    : null;

  const infoField = isPhone && fieldInfo !== null ? fieldViews[fieldInfo] : undefined;
  const infoOverride = infoField && form.valueOverrides?.[infoField.def.dataKey];
  const infoNewerLinkColumn = infoField && !currentCopies?.has(infoField.def.dataKey) && (infoField.def.isLink ? infoField.def.dataKey : linkedFieldSource(infoField.def)?.linkColumn);

  return (
    <>
      {activeField && !isPhone && (activeSummary || activeDiagnostic) && (
        <div className="record-field-hint">
          {activeDiagnostic && (
            <div className="record-field-diagnostic" data-level={activeField.diagnosticLevel} role="status">
              {activeDiagnostic}
              {activeField.facts.map(([key, value]) => <span key={key}> · {key}: {value}</span>)}
            </div>
          )}
          {activeSummary && <span className="record-field-info">
            <FieldDetailsPopover
              inStatusBar
              field={activeField.def}
              fields={form.fields}
              valuesByKey={fieldValuesByKey}
              linkDisplayByKey={fieldLinkDisplayByKey}
              modifiedKeys={modifiedFieldKeys}
              override={showsOverride(activeField.def, activeOverride, form.values[activeField.index]) ? activeOverride : null}
              resolvedLink={activeField.def.isLink ? form.resolvedLinks?.[activeField.def.dataKey] ?? null : null}
              linkedRow={activeLinkedRow}
              dataMenu={dataMenu}
              newerLink={activeNewerLinkColumn ? newerLinksByColumn[activeNewerLinkColumn] ?? null : null}
              accountingPeriod={activePeriod}
              filterLocked={activeField.filterLocked}
              lockedBy={activeField.lockedBy}
              carry={form.carry}
              facts={activeField.facts}
              onJumpToField={onSelectFieldByKey}
              onResetOverride={canResetOverride(activeField) && !busy ? () => onResetOverride(activeField.index) : undefined}
            />
            <span className="truncate font-medium" title={activeField.def.originalDisplayName}>
              {activeField.def.originalDisplayName}
            </span>
            {context && (
              <span className={`min-w-0 truncate border-l pl-3 ${activeSummary.noteTone === "warning" ? "text-warning-text" : "text-muted-foreground"}`} title={context}>
                {context}
              </span>
            )}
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
          className="record-field-info-sheet record-text gap-3 px-4"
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
                override={showsOverride(infoField.def, infoOverride, form.values[infoField.index]) ? infoOverride : null}
                resolvedLink={infoField.def.isLink ? form.resolvedLinks?.[infoField.def.dataKey] ?? null : null}
                newerLink={infoNewerLinkColumn ? newerLinksByColumn[infoNewerLinkColumn] ?? null : null}
                filterLocked={infoField.filterLocked}
                lockedBy={infoField.lockedBy}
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

/** Says at the end of a row that the program fills the value in, not the person. */
function ValueMark({ icon: Icon, title, children }: { icon: LucideIcon; title?: string; children: string }) {
  return (
    <span className="record-calculated" title={title} aria-label={children}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </span>
  );
}

function PostingMode({ profile, id, posting, busy, isPhone, reset }: {
  profile: string; id: string; posting: EnumPosting; busy: boolean; isPhone: boolean; reset: () => void;
}) {
  const [manual, setManual] = useState<boolean>();
  useEffect(() => {
    let current = true;
    if (!busy) void recordsApi.searchTableByColumn(profile, posting.table, posting.link, id, 2)
      .then(async ({ hits, total_count }) => {
        if (total_count !== 1 || hits.length !== 1) {
          if (current) setManual(undefined);
          return;
        }
        const row = await recordsApi.getRecord(profile, posting.table, hits[0].id);
        if (current) setManual(hasManualValue(valueOverridesFromResponse(row)[posting.value]));
      }).catch(() => { if (current) setManual(undefined); });
    return () => { current = false; };
  }, [profile, id, posting, busy]);
  if (manual === undefined) return null;
  if (!manual && !isPhone) return <ValueMark icon={Zap}>{tr("record-posted-automatically")}</ValueMark>;
  return <span className={isPhone ? "flex items-center gap-1 text-xs" : "ml-2 flex flex-wrap items-center gap-1.5 text-xs"}>
    {tr(manual ? "record-posted-manually" : "record-posted-automatically")}
    {manual && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={reset}>{tr("record-post-reset")}</Button>}
  </span>;
}
