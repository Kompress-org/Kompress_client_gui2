import type { ReactNode } from "react";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Filter, LayoutList, Search, X } from "lucide-react";
import { translate as tr } from "@/i18n";
import { accountingLocation, type AccountingRecordContext } from "@/modules/accounting/lib/accountingWorkspace";
import { RecordColumnsMenu } from "@/records/components/RecordColumnsMenu";
import type { RecordTabSwitcher } from "@/records/components/RecordTabs";
import type { NewerLinkedValues } from "@/records/lib/linkVersions";
import { recordFilterSummary, type ActiveRecordFilter, type FieldView } from "@/records/lib/recordEditorHelpers";
import type { FormStateShape } from "@/records/lib/state";
import { Button } from "@/shared/ui/button";

export function RecordTitle({ text, isPhone, tabSwitcher }: { text: string; isPhone: boolean; tabSwitcher?: RecordTabSwitcher }) {
  // On phones the title doubles as the tab switcher, since the tab strip is hidden there.
  return isPhone && tabSwitcher ? (
    <h1 className="min-w-0 text-sm font-semibold">
      <button type="button" aria-haspopup="dialog" className="-ml-1 flex min-h-10 w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-1 text-left focus-visible:outline-2 focus-visible:outline-ring" onClick={tabSwitcher.open}>
        <span className="min-w-0 truncate">{text}</span>
        {tabSwitcher.count > 1 && <span className="shrink-0 rounded-full bg-muted px-1.5 text-xs font-medium text-muted-foreground tabular-nums">{tabSwitcher.count}</span>}
        {(tabSwitcher.hasError || tabSwitcher.hasDirty) && (
          <span className={`h-2 w-2 shrink-0 rounded-full ${tabSwitcher.hasError ? "bg-destructive-text" : "bg-current"}`}>
            <span className="sr-only">{tr(tabSwitcher.hasError ? "record-buffer-save-failed" : "record-buffer-unsaved")}</span>
          </span>
        )}
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="sr-only">{tr("record-buffers-label")}</span>
      </button>
    </h1>
  ) : <h1 className="min-w-0 truncate text-sm font-semibold">{text}</h1>;
}

export type RecordTopBarProps = {
  profile: string;
  table: string;
  titleText: string;
  isPhone: boolean;
  tabSwitcher?: RecordTabSwitcher;
  carrySettings: ReactNode;
  reportReturn?: { profile?: unknown; path?: unknown; title?: unknown } | null;
  accountingContext?: AccountingRecordContext;
  accountingPeriodId?: string;
  filterEntryActive: boolean;
  busy: boolean;
  editing: boolean;
  filterDirty: boolean;
  recordFilter: ActiveRecordFilter | null;
  form: FormStateShape;
  fieldViews: FieldView[];
  activeField?: FieldView;
  fieldValuesByKey: Record<string, string>;
  fieldLinkDisplayByKey: Record<string, string>;
  modifiedFieldKeys: Set<string>;
  newerLinksByColumn: Record<string, NewerLinkedValues>;
  canResetOverride: (field: FieldView) => boolean;
  onResetOverride: (index: number) => void;
  onSelectField: (index: number) => void;
  tablePosition: { current: number; total: number } | null;
  positionText: string;
  filterPositionText: string;
  previousRecordDisabled: boolean;
  nextRecordDisabled: boolean;
  onLeaveRecord: (path: string | number) => void;
  onRunCommand: (id: string) => void;
  onClearFilterEntry: () => void;
  onCancelFilterEntry: () => void;
  onClearRecordFilter: () => void;
};

export function RecordTopBar({
  profile,
  table,
  titleText,
  isPhone,
  tabSwitcher,
  carrySettings,
  reportReturn,
  accountingContext,
  accountingPeriodId,
  filterEntryActive,
  busy,
  editing,
  filterDirty,
  recordFilter,
  form,
  fieldViews,
  activeField,
  fieldValuesByKey,
  fieldLinkDisplayByKey,
  modifiedFieldKeys,
  newerLinksByColumn,
  canResetOverride,
  onResetOverride,
  onSelectField,
  tablePosition,
  positionText,
  filterPositionText,
  previousRecordDisabled,
  nextRecordDisabled,
  onLeaveRecord,
  onRunCommand,
  onClearFilterEntry,
  onCancelFilterEntry,
  onClearRecordFilter,
}: RecordTopBarProps) {
  const factsByKey = Object.fromEntries(fieldViews.map((f) => [f.def.dataKey, f.facts]));
  const handleResetByKey = (dataKey: string) => {
    const f = fieldViews.find((view) => view.def.dataKey === dataKey);
    if (f && canResetOverride(f) && !busy) onResetOverride(f.index);
  };

  return (
    <div className="record-topline">
      {reportReturn?.profile === profile && typeof reportReturn.path === "string" && reportReturn.path.startsWith("/analytics?report=") && typeof reportReturn.title === "string" && (
        <Button variant="ghost" size="sm" className="h-7 max-md:h-9 max-md:min-w-0 max-md:max-w-full" onClick={() => onLeaveRecord(-1)}>
          <ArrowLeft />
          <span className="max-md:truncate">{tr("reports-back-report", { report: reportReturn.title })}</span>
        </Button>
      )}
      {/* The Accounting strip sits in the side panel, which starts closed on phones. */}
      {isPhone && accountingContext && !filterEntryActive && (
        <Button
          variant="ghost"
          size="sm"
          className="h-9 min-w-0 max-w-full"
          onClick={() => onLeaveRecord(accountingLocation(
            accountingContext.returnProfile ?? profile,
            accountingPeriodId || accountingContext.periodId || "",
            accountingContext.view ?? "journal",
            accountingContext.account,
            accountingContext.closing,
            accountingContext.kind === "journal" ? accountingContext.journalId : "",
          ))}
        >
          <ArrowLeft />
          <span className="truncate">{tr("accounting-back")}</span>
        </Button>
      )}
      {isPhone && filterEntryActive ? (
        <>
          <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{tr("record-filter-on")} · {table}</h1>
          <Button type="button" variant="ghost" size="sm" className="h-10 shrink-0" disabled={busy} onClick={onClearFilterEntry}>
            {tr("grants-clear")}
          </Button>
          <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0" aria-label={tr("common-cancel")} title={tr("common-cancel")} onClick={onCancelFilterEntry}>
            <X className="size-4" />
          </Button>
        </>
      ) : (
        <>
          <RecordTitle text={titleText} isPhone={isPhone} tabSwitcher={tabSwitcher} />
          {carrySettings}
          {isPhone ? (
            <div className="ml-auto flex shrink-0 items-center gap-1">
              <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0" aria-label={tr("record-command-find")} title={tr("record-command-find")} onClick={() => onRunCommand("find")}>
                <Search className="size-4" />
              </Button>
              <Button
                type="button"
                variant={recordFilter || form.activeFilter ? "secondary" : "ghost"}
                size="icon"
                className="size-10 shrink-0"
                aria-pressed={Boolean(recordFilter || form.activeFilter)}
                aria-label={recordFilter || form.activeFilter ? tr("record-filter-off") : tr("record-filter-on")}
                title={recordFilter || form.activeFilter ? tr("record-filter-off") : tr("record-filter-on")}
                onClick={() => onRunCommand("filter")}
              >
                <Filter className="size-4" />
              </Button>
              <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0" aria-label={tr("record-grid-mode-cards")} title={tr("record-view-grid")} onClick={() => onRunCommand("view")}>
                <LayoutList className="size-4" />
              </Button>
              <RecordColumnsMenu
                fields={form.fields}
                isPhone
                triggerClassName="size-10 px-0"
                activeDataKey={activeField?.def.dataKey}
                onSelectField={onSelectField}
                valuesByKey={fieldValuesByKey}
                linkDisplayByKey={fieldLinkDisplayByKey}
                modifiedKeys={modifiedFieldKeys}
                resolvedLinks={form.resolvedLinks}
                newerLinksByColumn={newerLinksByColumn}
                scriptOverrides={form.scriptOverrides}
                carry={form.carry}
                factsByKey={factsByKey}
                onResetOverride={handleResetByKey}
              />
            </div>
          ) : (
            <RecordColumnsMenu
              fields={form.fields}
              isPhone={false}
              activeDataKey={activeField?.def.dataKey}
              onSelectField={onSelectField}
              valuesByKey={fieldValuesByKey}
              linkDisplayByKey={fieldLinkDisplayByKey}
              modifiedKeys={modifiedFieldKeys}
              resolvedLinks={form.resolvedLinks}
              newerLinksByColumn={newerLinksByColumn}
              scriptOverrides={form.scriptOverrides}
              carry={form.carry}
              factsByKey={factsByKey}
              onResetOverride={handleResetByKey}
            />
          )}
          {recordFilter && (
            <span className="record-filter-chip">
              <span className="min-w-0 truncate">{tr("record-filter-only", { query: recordFilterSummary(recordFilter) })}</span>
              <button type="button" aria-label={tr("grants-clear")} title={tr("grants-clear")} disabled={busy || filterDirty} onClick={onClearRecordFilter}><X className="size-3" /></button>
            </span>
          )}
          {!isPhone && (
            <div className="ml-auto flex shrink-0 items-center gap-0.5">
              {recordFilter && form.id && tablePosition && (
                <span className="whitespace-nowrap px-1 font-mono text-xs text-muted-foreground tabular-nums">
                  {tablePosition.current > 0 ? tablePosition.current : "—"}/{tablePosition.total}
                </span>
              )}
              <Button type="button" tabIndex={editing ? -1 : undefined} variant="ghost" size="icon-sm" className="h-7 w-7 max-md:h-9 max-md:w-9" disabled={previousRecordDisabled} aria-label={tr("record-command-previous")} title={tr("record-command-previous")} onClick={() => onRunCommand("previous")}><ChevronLeft /></Button>
              <span className="whitespace-nowrap px-1 font-mono text-xs text-muted-foreground tabular-nums" title={recordFilter ? filterPositionText : positionText}>
                {recordFilter ? filterPositionText : positionText}
              </span>
              <Button type="button" tabIndex={editing ? -1 : undefined} variant="ghost" size="icon-sm" className="h-7 w-7 max-md:h-9 max-md:w-9" disabled={nextRecordDisabled} aria-label={tr("record-command-next")} title={tr("record-command-next")} onClick={() => onRunCommand("next")}><ChevronRight /></Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
