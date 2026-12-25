import { memo, useCallback, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MutableRefObject, type RefObject } from "react";
import { flushSync } from "react-dom";
import { CircleAlert, ExternalLink, SquareFunction, TriangleAlert } from "lucide-react";
import { translate as tr } from "@/i18n";
import { AccountNumber } from "@/modules/accounting/components/AccountNumber";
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
import { COMPANY_DIRECTORY_TABLE, companyFieldDirectory, isCompanyTable, type CompanySelection } from "@/records/lib/companies";
import { acceptsOverride, hasManualValue, type ValueOverrideEntry } from "@/records/lib/computedScripts";
import { fieldSummaryInfo, fieldTagInfo, linkedFieldSource } from "@/records/lib/fieldInfo";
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
import { semanticKindFor } from "@/records/lib/semantics";
import type { FormStateShape } from "@/records/lib/state";
import type { FieldValidation } from "@/records/lib/validation";
import type { RecordFormSelection } from "@/records/recordForm";
import { Placeholder } from "@/shared/layout/Placeholder";
import { formatFieldValue, temporalInputType } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { DrawWhileOpen } from "@/shared/utils/memoParts";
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
  onSetActive: (index: number) => void;
  onSetStatusHint: (hint: string) => void;
  onOpenFieldInfo: (index: number) => void;
  onBeginFieldEdit: (field: FieldView | undefined) => void;
  onFinishFieldEdit: () => void;
  onEditFieldByTouch: (field: FieldView) => boolean;
  onSetBooleanFieldDirectly: (field: FieldView, value: string) => void;
  onFieldChoiceKeyDown: (event: ReactKeyboardEvent) => void;
  onUpdateField: (dataKey: string, value: string, pin?: boolean) => void;
  onFillTodayWord: (dataKey: string, text: string) => void;
  onUpdateCompanyQuery: (dataKey: string, query: string) => void;
  onUpdateLinkField: (fieldIndex: number, id: string, displayValues: string[], company?: CompanySelection) => void;
  onOpenCompanyCreate: () => void;
  onOpenLinkPicker: (dataKey: string, targetTable: string, query?: string) => void;
  onGoToDefinition: (field: FieldView) => void;
  onEnterEditAtField?: (index: number) => void;
};

type RecordFieldRowActions = {
  coarsePointer: () => boolean;
  fieldEditing: number | null;
  onResetOverride: (index: number) => void;
  onSetActive: (index: number) => void;
  onSetStatusHint: (hint: string) => void;
  onOpenFieldInfo: (index: number) => void;
  onBeginFieldEdit: (field: FieldView | undefined) => void;
  onFinishFieldEdit: () => void;
  onEditFieldByTouch: (field: FieldView) => boolean;
  onSetBooleanFieldDirectly: (field: FieldView, value: string) => void;
  onFieldChoiceKeyDown: (event: ReactKeyboardEvent) => void;
  onUpdateField: (dataKey: string, value: string, pin?: boolean) => void;
  onFillTodayWord: (dataKey: string, text: string) => void;
  onUpdateCompanyQuery: (dataKey: string, query: string) => void;
  onUpdateLinkField: (fieldIndex: number, id: string, displayValues: string[], company?: CompanySelection) => void;
  onOpenCompanyCreate: () => void;
  onOpenLinkPicker: (dataKey: string, targetTable: string, query?: string) => void;
  onGoToDefinition: (field: FieldView) => void;
  onEnterEditAtField?: (index: number) => void;
};

type RecordFieldRowProps = {
  field: FieldView;
  rawValue: string;
  override: ValueOverrideEntry | undefined;
  companyQuery: string | undefined;
  companyDirectory?: ReturnType<typeof companyFieldDirectory>;
  ownerProfile: string;
  recordId: string;
  profile: string;
  bufferKey: string;
  authServerId: string;
  authUserId: string;
  isPhone: boolean;
  touch: boolean;
  busy: boolean;
  editing: boolean;
  viewingSavedVersion: boolean;
  canWrite: boolean;
  validation: FieldValidation | null;
  visited: boolean;
  isFieldActive: boolean;
  isEditingField: boolean;
  staleLink: boolean;
  selectionKind: "chars" | "lines" | null;
  rowCursor: number | null;
  charSelStart: number;
  charSelEnd: number;
  canReset: boolean;
  isMultiline: boolean;
  pricingCatalog?: ReturnType<typeof usePricingCatalog>;
  activeLabelRef: RefObject<HTMLDivElement | null>;
  openedByTapRef: MutableRefObject<number | null>;
  typedLinkQueries: MutableRefObject<Record<string, string>>;
  actionsRef: RefObject<RecordFieldRowActions>;
};

const RecordFieldRow = memo(function RecordFieldRow({
  field: f,
  rawValue,
  override,
  companyQuery,
  companyDirectory,
  ownerProfile,
  recordId,
  profile,
  bufferKey,
  authServerId,
  authUserId,
  isPhone,
  touch,
  busy,
  editing,
  viewingSavedVersion,
  canWrite,
  validation,
  visited,
  isFieldActive,
  isEditingField,
  staleLink,
  selectionKind,
  rowCursor,
  charSelStart,
  charSelEnd,
  canReset,
  isMultiline,
  pricingCatalog,
  activeLabelRef,
  openedByTapRef,
  typedLinkQueries,
  actionsRef,
}: RecordFieldRowProps) {
  const fieldReadOnly = viewingSavedVersion || f.def.isComputed || f.filterLocked || !!f.def.childReference || !canWrite;
  const inlinePhoneBoolean = isPhone && !fieldReadOnly && f.isBoolean;
  const rawText = !f.def.isLink && !f.def.isAccountNumber && !f.def.catalogReference && !f.isBoolean
    && !temporalInputType(f.def.dataType) && f.linkDisplay === undefined && !companyQuery
    && f.value === rawValue && (f.displayValue === f.value || (f.value === "" && f.displayValue === "—"));
  // Phones never show desktop Helix's character block cursor.
  const canvasText = !isPhone && !editing && rawText && (isFieldActive || selectionKind === "chars")
    ? recordCanvasText(f.value, rowCursor, charSelStart, charSelEnd)
    : null;
  const shownDiagnostic = visited ? f.diagnostic : "";
  const fieldTag = fieldTagInfo(f.def, { overridden: hasManualValue(override), stale: staleLink });
  const showCalculation = !isPhone && !f.def.isLink && !f.def.childReference && fieldTag?.kind === "script-strict";
  const requiredBy = validation?.required_by ?? [];
  const isRequired = Boolean(validation?.required);
  const isConditionallyRequired = !isRequired && requiredBy.length > 0;
  const requiredTitle = requiredBy.length > 0
    ? tr("field-rule-required-by", { columns: requiredBy.join(", ") })
    : isRequired
      ? tr("field-rule-required")
      : undefined;
  const problem = shownDiagnostic && <div className="record-field-diagnostic" data-level={f.diagnosticLevel} role="status">{shownDiagnostic}</div>;
  const isEmptyEditableOnPhone = isPhone && !fieldReadOnly && !f.value && !f.linkDisplay && !companyQuery;
  // Phones show every value on one line and the focused field in full (desktop is meant to follow).
  // Amounts and dates are never cut, since a hidden digit reads as a different value. They wrap instead.
  const numberValue = isNumberDataType(f.def.dataType);
  const neverCut = numberValue || semanticKindFor(f.def.dataType).startsWith("jiff-");
  const middleCut = isPhone && !isFieldActive && !neverCut && f.value !== "" && f.linkDisplay === undefined
    && !f.def.isAccountNumber && !companyQuery;

  return (
    <div
      data-active={isFieldActive || undefined}
      data-editable={!fieldReadOnly ? "true" : undefined}
      data-bool-inline={inlinePhoneBoolean ? "true" : undefined}
      data-line-selected={(!isPhone && selectionKind === "lines") || undefined}
      data-number={(isPhone && numberValue) || undefined}
      data-problem={isPhone && shownDiagnostic ? (f.diagnosticLevel === "warning" ? "warning" : "error") : undefined}
      onClick={(event) => {
        const actions = actionsRef.current;
        const currentFieldEditing = actions.fieldEditing;
        if ((isPhone || actions.coarsePointer()) && event.target instanceof Element && event.target.closest("button, a[href]")) return;
        // The label column has no room for an Info button, so the focused field's label opens its details.
        if (isPhone && isFieldActive && event.target instanceof Element && event.target.closest(".record-field-label")) {
          actions.onOpenFieldInfo(f.index);
          return;
        }
        if (isPhone && fieldReadOnly) {
          actions.onOpenFieldInfo(f.index);
          return;
        }
        if (editing && currentFieldEditing !== null && (f.def.isComputed || f.filterLocked)) return;
        if (!editing && !fieldReadOnly && (isPhone || (actions.coarsePointer() && event.target instanceof Element && !!event.target.closest(".record-field-value")))) {
          openedByTapRef.current = f.index;
          if (actions.onEditFieldByTouch(f)) return;
        }
        const switchField = () => {
          if (currentFieldEditing !== null && currentFieldEditing !== f.index) actions.onFinishFieldEdit();
          actions.onSetActive(f.index);
          actions.onSetStatusHint("");
          if (editing) {
            if (isPhone || actions.coarsePointer()) openedByTapRef.current = f.index;
            actions.onBeginFieldEdit(f);
          }
        };
        // Switching fields on phones/touch focuses the next editor inside the tap so the keyboard stays up.
        if (editing && currentFieldEditing !== f.index && (isPhone || actions.coarsePointer())) flushSync(switchField);
        else switchField();
      }}
      onDoubleClick={(event) => {
        if (isPhone || editing || viewingSavedVersion) return;
        if (event.target instanceof Element && event.target.closest("button, a[href]")) return;
        if (fieldReadOnly) {
          actionsRef.current.onSetStatusHint(tr("record-read-only-hint"));
          return;
        }
        actionsRef.current.onEnterEditAtField?.(f.index);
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
        {hasManualValue(override) && (!isPhone || isFieldActive) && (
          <span className="shrink-0 text-xs text-warning-text" title={tr("record-script-override-detail", { expected: formatFieldValue(override!.expected ?? "", f.def.dataType), actual: formatFieldValue(override!.actual ?? f.value, f.def.dataType) })}>
            {tr("record-script-override")}
          </span>
        )}
        {editing && isFieldActive && !fieldReadOnly && acceptsOverride(f.def)
          && !hasManualValue(override) && (
          <button
            type="button"
            className="shrink-0 text-xs underline"
            disabled={busy}
            onClick={(event) => {
              event.stopPropagation();
              actionsRef.current.onUpdateField(f.def.dataKey, f.value, true);
            }}
          >
            {tr("record-keep-manual")}
          </button>
        )}
        {canReset && (!isPhone || isFieldActive) && (
          <button
            type="button"
            className="shrink-0 text-xs underline"
            disabled={busy}
            onClick={(event) => {
              event.stopPropagation();
              actionsRef.current.onResetOverride(f.index);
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
        {isEditingField && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && f.def.catalogReference && pricingCatalog ? (
          <div data-record-field-editor>
            <CatalogReferenceInput
              value={f.value}
              choices={catalogReferenceChoices(pricingCatalog.tables, f.def.catalogReference)}
              onChange={(value) => actionsRef.current.onUpdateField(f.def.dataKey, value)}
              label={f.def.originalDisplayName}
              loading={pricingCatalog.loading}
              error={pricingCatalog.error}
              onRefresh={pricingCatalog.refresh}
              onPopupKeyDown={(event) => actionsRef.current.onFieldChoiceKeyDown(event)}
              defaultOpen={(isPhone || touch) && openedByTapRef.current === f.index}
            />
          </div>
        ) : isEditingField && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && revaluationChoices[f.def.dataType] ? (
          <Select
            value={`choice:${f.value}`}
            defaultOpen={(isPhone || touch) && openedByTapRef.current === f.index}
            onOpenChange={(open) => { if (!open && openedByTapRef.current === f.index) openedByTapRef.current = null; }}
            onValueChange={(value) => actionsRef.current.onUpdateField(f.def.dataKey, value.slice("choice:".length))}
          >
            <SelectTrigger
              className="w-full min-w-0"
              aria-label={f.def.originalDisplayName}
              autoFocus
              data-record-field-editor
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" onKeyDown={(event) => actionsRef.current.onFieldChoiceKeyDown(event)}>
              {revaluationChoices[f.def.dataType].map((choice) => (
                <SelectItem key={choice.value} value={`choice:${choice.value}`}>
                  {tr(choice.labelKey)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : isEditingField && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && f.choices ? (
          <Select
            value={`choice:${f.value}`}
            defaultOpen={(isPhone || touch) && openedByTapRef.current === f.index}
            onOpenChange={(open) => { if (!open && openedByTapRef.current === f.index) openedByTapRef.current = null; }}
            onValueChange={(value) => actionsRef.current.onUpdateField(f.def.dataKey, value.slice("choice:".length))}
          >
            <SelectTrigger className="w-full min-w-0" aria-label={f.def.originalDisplayName} autoFocus data-record-field-editor>
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" onKeyDown={(event) => actionsRef.current.onFieldChoiceKeyDown(event)}>
              {!f.choices.includes(f.value) && <SelectItem value={`choice:${f.value}`} disabled>{f.value || "—"}</SelectItem>}
              {f.choices.map((value) => <SelectItem key={value} value={`choice:${value}`}>{value || "—"}</SelectItem>)}
            </SelectContent>
          </Select>
        ) : isEditingField && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && f.def.isAccountNumber ? (
          <div className="flex min-w-0 items-center gap-1.5" data-record-field-editor>
            <AccountNumberInput
              profile={profile}
              value={f.value}
              onChange={(value) => actionsRef.current.onUpdateField(f.def.dataKey, value)}
              placeholder={f.def.originalDisplayName}
              autoFocus
              problem={problem}
            />
          </div>
        ) : isEditingField && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && f.def.isLink ? (
          <div className="flex min-w-0 items-center gap-1.5" data-record-field-editor>
            {isCompanyTable(f.def.linkTargetTable) ? (
              <CompanyInput
                key={`${authServerId}:${authUserId}:${bufferKey}:${recordId}:${f.def.dataKey}`}
                active={isFieldActive}
                directory={companyDirectory}
                problem={problem}
                profile={ownerProfile}
                query={companyQuery}
                selectedDisplay={f.linkDisplay ?? f.value}
                onQuery={(query) => actionsRef.current.onUpdateCompanyQuery(f.def.dataKey, query)}
                onSelect={company => actionsRef.current.onUpdateLinkField(f.index, company.id, [], company)}
                onCreate={() => actionsRef.current.onOpenCompanyCreate()}
              />
            ) : (
              <RecordLinkInput
                profile={profile}
                targetTable={f.def.linkTargetTable!}
                displayColumns={f.def.linkDisplayColumns ?? []}
                selected={!!f.value}
                selectedDisplay={f.linkDisplay ?? ""}
                onClearSelection={() => actionsRef.current.onUpdateField(f.def.dataKey, "")}
                onSelect={(id, displayValues) => { delete typedLinkQueries.current[f.def.dataKey]; actionsRef.current.onUpdateLinkField(f.index, id, displayValues); }}
                onQueryChange={(text) => { typedLinkQueries.current[f.def.dataKey] = text; }}
                placeholder={f.def.originalDisplayName}
                autoFocus
                problem={problem}
                isPhone={isPhone}
                onOpenPicker={(query) => actionsRef.current.onOpenLinkPicker(f.def.dataKey, f.def.linkTargetTable!, query)}
              />
            )}
            {f.def.linkTargetTable && !isCompanyTable(f.def.linkTargetTable) && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 shrink-0 max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                onClick={() => actionsRef.current.onOpenLinkPicker(f.def.dataKey, f.def.linkTargetTable!, f.value ? "" : typedLinkQueries.current[f.def.dataKey]?.trim() ?? "")}
              >
                {tr("gui-pick")}
              </Button>
            )}
          </div>
        ) : isEditingField && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && !f.isBoolean ? (
          <div className="space-y-1.5" data-record-field-editor>
            {(isPhone || touch) && temporalInputType(f.def.dataType) === "date" ? (
              <DatePicker
                id={`record-field-${bufferKey}-${f.def.dataKey}`}
                label={f.def.originalDisplayName}
                value={f.value}
                onValueChange={(value) => {
                  actionsRef.current.onUpdateField(f.def.dataKey, value);
                  actionsRef.current.onFillTodayWord(f.def.dataKey, value);
                }}
                inputClassName="h-7 text-sm md:text-sm"
                inputProps={{ ...mobileInputProps(f.def), autoFocus: isFieldActive }}
              />
            ) : isMultiline ? (
              <Textarea
                value={f.value}
                onChange={(e) => actionsRef.current.onUpdateField(f.def.dataKey, e.target.value)}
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
                onValueChange={(value) => actionsRef.current.onUpdateField(f.def.dataKey, value)}
                placeholder={f.def.originalDisplayName}
                aria-label={f.def.originalDisplayName}
                autoFocus={isFieldActive}
              />
            ) : (
              <Input
                {...(isPhone || touch ? mobileInputProps(f.def) : {})}
                value={f.value}
                onChange={(e) => {
                  actionsRef.current.onUpdateField(f.def.dataKey, e.target.value);
                  if (temporalInputType(f.def.dataType) === "date") actionsRef.current.onFillTodayWord(f.def.dataKey, e.target.value);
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
        ) : (inlinePhoneBoolean || (isEditingField && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked && f.isBoolean)) ? (
          <div className={`flex gap-1.5 ${inlinePhoneBoolean ? "record-phone-bool-group" : ""}`} data-record-field-editor={isEditingField && editing ? "" : undefined}>
            <Button
              type="button"
              autoFocus={!isPhone && isEditingField && editing && f.value !== "false"}
              size="sm"
              className={inlinePhoneBoolean ? "min-h-11 flex-1" : "h-7 [@media(pointer:coarse)]:min-h-10"}
              variant={f.value === "true" ? "default" : "outline"}
              disabled={busy}
              onClick={(event) => {
                event.stopPropagation();
                if (inlinePhoneBoolean) actionsRef.current.onSetBooleanFieldDirectly(f, "true");
                else actionsRef.current.onUpdateField(f.def.dataKey, "true");
              }}
            >
              {tr("common-yes")}
            </Button>
            <Button
              type="button"
              autoFocus={!isPhone && isEditingField && editing && f.value === "false"}
              size="sm"
              className={inlinePhoneBoolean ? "min-h-11 flex-1" : "h-7 [@media(pointer:coarse)]:min-h-10"}
              variant={f.value === "false" ? "default" : "outline"}
              disabled={busy}
              onClick={(event) => {
                event.stopPropagation();
                if (inlinePhoneBoolean) actionsRef.current.onSetBooleanFieldDirectly(f, "false");
                else actionsRef.current.onUpdateField(f.def.dataKey, "false");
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
                if (inlinePhoneBoolean) actionsRef.current.onSetBooleanFieldDirectly(f, "");
                else actionsRef.current.onUpdateField(f.def.dataKey, "");
              }}
            >
              {tr("grants-clear")}
            </Button>
          </div>
        ) : viewingSavedVersion && f.def.childReference && !f.value ? (
          <span className="text-sm text-muted-foreground">{tr("ui-unavailable")}</span>
        ) : !isPhone && (f.def.isLink || (f.def.childReference && recordId)) ? (
          <div className="flex min-w-0 items-center gap-1.5">
            {(f.linkDisplay || f.value || f.def.childReference) ? (
              <button
                type="button"
                tabIndex={isFieldActive ? (editing ? -1 : undefined) : -1}
                title={f.linkDisplay ?? f.displayValue}
                onClick={(event) => {
                  event.stopPropagation();
                  actionsRef.current.onGoToDefinition(f);
                }}
                className="inline-flex h-6 max-w-full cursor-pointer items-center gap-1.5 rounded-md border bg-secondary px-2 text-sm text-secondary-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="min-w-0 truncate">
                  {companyQuery || f.linkDisplay || (f.value === "" && f.displayValue === "—" ? tr("gui-open") : f.displayValue)}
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
                    actionsRef.current.onGoToDefinition(f);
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
              {middleCut ? <MiddleEllipsis text={f.displayValue} /> : canvasText ?? (f.def.isAccountNumber && f.value ? <AccountNumber value={f.value} /> : companyQuery || (f.linkDisplay ?? (isEmptyEditableOnPhone ? <span className="record-field-placeholder text-muted-foreground">{f.def.originalDisplayName}</span> : (f.value === "" && f.displayValue === "—" ? "\u00a0" : f.displayValue))))}
            </div>
            {showCalculation && (
              <span className="record-calculated" title={fieldTag.title} aria-label={tr("record-calculated")}>
                <SquareFunction className="size-3.5 shrink-0" aria-hidden />
                <span>{tr("record-calculated")}</span>
              </span>
            )}
            {(f.def.isLink || (f.def.childReference && recordId)) && (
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
                  actionsRef.current.onGoToDefinition(f);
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
});

export function RecordFormFields({
  profile,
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
  const actionsRef = useRef<RecordFieldRowActions>({
    coarsePointer,
    fieldEditing,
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
  });
  actionsRef.current = {
    coarsePointer,
    fieldEditing,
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
  };
  const canWrite = form.id ? recordAccess.canUpdate : recordAccess.canInsert;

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
            const isEditingField = fieldEditing === f.index;
            const activeEditor = isEditingField && editing && !viewingSavedVersion && !f.def.isComputed && !f.filterLocked;
            const selected = selection !== null && f.index >= firstSelectedField && f.index <= lastSelectedField;
            const selectionKind = selected ? selection?.kind ?? null : null;
            const hasCharSelection = !isPhone && !editing && selectionKind === "chars";
            const isTextBranch = activeEditor && !f.isBoolean && !f.def.catalogReference && !revaluationChoices[f.def.dataType]
              && !f.choices && !f.def.isAccountNumber && !f.def.isLink && !((isPhone || touch) && temporalInputType(f.def.dataType) === "date");

            return (
              <RecordFieldRow
                key={f.def.dataKey}
                field={f}
                rawValue={form.values[f.index] ?? ""}
                override={form.valueOverrides?.[f.def.dataKey]}
                companyQuery={form.companyQueries?.[f.def.dataKey]}
                companyDirectory={activeEditor && f.def.isLink && isCompanyTable(f.def.linkTargetTable) ? companyFieldDirectory(form, f.def.dataKey) : undefined}
                ownerProfile={form.ownerProfile}
                recordId={form.id}
                profile={profile}
                bufferKey={bufferKey}
                authServerId={authServerId}
                authUserId={authUserId}
                isPhone={isPhone}
                touch={touch}
                busy={busy}
                editing={editing}
                viewingSavedVersion={viewingSavedVersion}
                canWrite={canWrite}
                validation={fieldValidations[f.index] ?? null}
                visited={visitedFields.has(f.index)}
                isFieldActive={isFieldActive}
                isEditingField={isEditingField}
                staleLink={staleLinkColumns.has(f.def.dataKey)}
                selectionKind={selectionKind}
                rowCursor={!isPhone && !editing && isFieldActive ? cursor : null}
                charSelStart={hasCharSelection ? (f.index === firstSelectedField ? firstSelectedCursor : 0) : Infinity}
                charSelEnd={hasCharSelection && f.index === lastSelectedField ? lastSelectedCursor : Infinity}
                canReset={canResetOverride(f)}
                isMultiline={isTextBranch ? multilineEditor(f) : false}
                pricingCatalog={activeEditor && f.def.catalogReference ? pricingCatalog : undefined}
                activeLabelRef={activeLabelRef}
                openedByTapRef={openedByTapRef}
                typedLinkQueries={typedLinkQueries}
                actionsRef={actionsRef}
              />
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
  const activeNewerLinkColumn = activeField && (activeField.def.isLink ? activeField.def.dataKey : linkedFieldSource(activeField.def)?.linkColumn);
  const activeDiagnostic = !isPhone && showActiveDiagnostic && activeField ? activeField.diagnostic : "";
  const getActiveLinkedRow = useCallback(
    () => (!isPhone && activeField?.def.isLink ? linkedRowSnapshot(form, activeField.def, targetFormatter) : null),
    [isPhone, form, activeField, targetFormatter],
  );
  const activePeriod = activeField
    ? accountingPeriodForField(form.tableName, activeField.def.dataKey, activeField.value, accountingDateColumn, accountingPeriod)
    : null;

  const infoField = isPhone && fieldInfo !== null ? fieldViews[fieldInfo] : undefined;
  const infoOverride = infoField && form.valueOverrides?.[infoField.def.dataKey];
  const infoNewerLinkColumn = infoField && (infoField.def.isLink ? infoField.def.dataKey : linkedFieldSource(infoField.def)?.linkColumn);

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
              override={hasManualValue(activeOverride) ? activeOverride : null}
              resolvedLink={activeField.def.isLink ? form.resolvedLinks?.[activeField.def.dataKey] ?? null : null}
              getLinkedRow={getActiveLinkedRow}
              dataMenu={dataMenu}
              newerLink={activeNewerLinkColumn ? newerLinksByColumn[activeNewerLinkColumn] ?? null : null}
              accountingPeriod={activePeriod}
              filterLocked={activeField.filterLocked}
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
      <DrawWhileOpen open={isActive && !!infoField}>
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
                override={hasManualValue(infoOverride) ? infoOverride : null}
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
      </DrawWhileOpen>
    </>
  );
}
