import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowLeft,
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Columns2,
  Copy,
  FileText,
  Filter,
  LayoutList,
  MoreHorizontal,
  PanelRight,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import { isCompanyTable } from "@/records/lib/companies";
import { translate as tr } from "@/i18n";
import { accountingLocation, type AccountingRecordContext } from "@/modules/accounting/lib/accountingWorkspace";
import { RecordColumnsMenu } from "@/records/components/RecordColumnsMenu";
import type { RecordTabSwitcher } from "@/records/components/RecordTabs";
import type { NewerLinkedValues } from "@/records/lib/linkVersions";
import { recordFilterSummary, type ActiveRecordFilter, type FieldView, type RecordViewMode } from "@/records/lib/recordEditorHelpers";
import type { FormStateShape } from "@/records/lib/state";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { Input } from "@/shared/ui/input";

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

export function RecordViewSwitcher({
  viewMode,
  disabled = false,
  onSelectView,
}: {
  viewMode: RecordViewMode;
  disabled?: boolean;
  onSelectView: (view: RecordViewMode) => void;
}) {
  const options: Array<{ value: RecordViewMode; label: string; icon: ReactNode }> = [
    { value: "form", label: tr("record-view-form"), icon: <FileText className="size-3.5" /> },
    { value: "split", label: tr("record-view-split"), icon: <Columns2 className="size-3.5" /> },
    { value: "grid", label: tr("record-view-grid"), icon: <Table2 className="size-3.5" /> },
  ];
  return (
    <div
      role="group"
      aria-label={tr("record-view-switcher")}
      className="inline-flex shrink-0 items-center rounded-md border bg-muted p-0.5"
    >
      {options.map((option) => {
        const active = viewMode === option.value;
        return (
          <button
            key={option.value}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onSelectView(option.value)}
            className={`inline-flex h-6 cursor-pointer items-center gap-1 rounded px-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 ${active ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}
          >
            {option.icon}
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export type RecordTopBarProps = {
  profile: string;
  table: string;
  titleText: string;
  isPhone: boolean;
  viewMode: RecordViewMode;
  tabSwitcher?: RecordTabSwitcher;
  carrySettings: ReactNode;
  documentsButton: ReactNode;
  reportReturn?: { profile?: unknown; path?: unknown; title?: unknown } | null;
  accountingContext?: AccountingRecordContext;
  accountingPeriodId?: string;
  filterEntryActive: boolean;
  busy: boolean;
  editing: boolean;
  dirty: boolean;
  viewingSavedVersion: boolean;
  conflictReady: boolean;
  saveVersionBlockedReason?: string;
  recordAccess: { canInsert: boolean; canUpdate: boolean; canDelete: boolean; canSaveVersion: boolean };
  panelOpen: boolean;
  inspectorBadgeCount?: number;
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
  onSelectView: (view: RecordViewMode) => void;
  onTogglePanel: () => void;
  onDuplicate: () => void;
  onScanQr?: () => void;
  onJumpToRow: (target: string) => void;
  onReviewCompanies: () => void;
  onOpenDataEntrySettings: () => void;
  onClearFilterEntry: () => void;
  onCancelFilterEntry: () => void;
  onClearRecordFilter: () => void;
};

export function RecordTopBar({
  profile,
  table,
  titleText,
  isPhone,
  viewMode,
  tabSwitcher,
  carrySettings,
  documentsButton,
  reportReturn,
  accountingContext,
  accountingPeriodId,
  filterEntryActive,
  busy,
  editing,
  dirty,
  viewingSavedVersion,
  conflictReady,
  saveVersionBlockedReason,
  recordAccess,
  panelOpen,
  inspectorBadgeCount = 0,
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
  onSelectView,
  onTogglePanel,
  onDuplicate,
  onScanQr,
  onJumpToRow,
  onReviewCompanies,
  onOpenDataEntrySettings,
  onClearFilterEntry,
  onCancelFilterEntry,
  onClearRecordFilter,
}: RecordTopBarProps) {
  const [jumpEditing, setJumpEditing] = useState(false);
  const [jumpValue, setJumpValue] = useState("");
  useEffect(() => {
    if (editing || filterEntryActive || viewingSavedVersion) setJumpEditing(false);
  }, [editing, filterEntryActive, viewingSavedVersion]);

  const factsByKey = Object.fromEntries(fieldViews.map((f) => [f.def.dataKey, f.facts]));
  const handleResetByKey = (dataKey: string) => {
    const f = fieldViews.find((view) => view.def.dataKey === dataKey);
    if (f && canResetOverride(f) && !busy) onResetOverride(f.index);
  };

  function submitJump(event: FormEvent) {
    event.preventDefault();
    const cleaned = jumpValue.trim();
    setJumpEditing(false);
    setJumpValue("");
    if (/^[1-9]\d*$/.test(cleaned)) onJumpToRow(cleaned);
  }

  const canEditCurrent = !viewingSavedVersion && (form.id ? recordAccess.canUpdate : recordAccess.canInsert);
  const canCreateNew = !viewingSavedVersion && recordAccess.canInsert && !editing && !(!form.id && form.hasUnsavedChanges);
  const canScanQr = canCreateNew || (!viewingSavedVersion && recordAccess.canInsert && editing && !form.id);
  const canDuplicate = Boolean(form.id) && !viewingSavedVersion && recordAccess.canInsert && !editing && !dirty && !busy;
  const canSaveVersion = Boolean(form.id) && !viewingSavedVersion && recordAccess.canSaveVersion && !saveVersionBlockedReason && !busy && !editing && !dirty;
  const canDelete = Boolean(form.id) && !viewingSavedVersion && recordAccess.canDelete && !busy && !editing && !dirty;
  const pagerEdgeDisabled = busy || viewingSavedVersion || filterEntryActive || (recordFilter ? form.totalCount === 0 : !form.id && form.totalCount === 0);

  if (isPhone) {
    return (
      <div className="record-topline">
        {reportReturn?.profile === profile && typeof reportReturn.path === "string" && reportReturn.path.startsWith("/analytics?report=") && typeof reportReturn.title === "string" && (
          <Button variant="ghost" size="sm" className="h-7 max-md:h-9 max-md:min-w-0 max-md:max-w-full" onClick={() => onLeaveRecord(-1)}>
            <ArrowLeft />
            <span className="max-md:truncate">{tr("reports-back-report", { report: reportReturn.title })}</span>
          </Button>
        )}
        {/* The Accounting strip sits in the side panel, which starts closed on phones. */}
        {accountingContext && !filterEntryActive && (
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
        {filterEntryActive ? (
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
            <RecordTitle text={titleText} isPhone tabSwitcher={tabSwitcher} />
            {carrySettings}
            <div className="ml-auto flex shrink-0 items-center gap-1">
              {documentsButton}
              {onScanQr && recordAccess.canInsert && !viewingSavedVersion && (
                <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0" disabled={busy || !canScanQr} aria-label={tr("qr-scan-action")} title={tr("qr-scan-action")} onClick={onScanQr}>
                  <QrCode className="size-4" />
                </Button>
              )}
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
            {recordFilter && (
              <span className="record-filter-chip">
                <span className="min-w-0 truncate">{tr("record-filter-only", { query: recordFilterSummary(recordFilter) })}</span>
                <button type="button" aria-label={tr("grants-clear")} title={tr("grants-clear")} disabled={busy || filterDirty} onClick={onClearRecordFilter}><X className="size-3" /></button>
              </span>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="record-topline flex-wrap gap-y-1.5 border-b bg-card">
      {reportReturn?.profile === profile && typeof reportReturn.path === "string" && reportReturn.path.startsWith("/analytics?report=") && typeof reportReturn.title === "string" && (
        <Button variant="ghost" size="sm" className="h-7 shrink-0" onClick={() => onLeaveRecord(-1)}>
          <ArrowLeft />
          <span>{tr("reports-back-report", { report: reportReturn.title })}</span>
        </Button>
      )}

      {filterEntryActive ? (
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate text-sm font-semibold">{tr("record-filter-on")} · {table}</span>
          <div className="ml-auto flex items-center gap-1.5">
            <Button type="button" size="sm" className="h-7" disabled={busy} onClick={() => onRunCommand("applyFilter")}>
              <Filter className="size-3.5" />
              {tr("record-filter-on")}
            </Button>
            <Button type="button" variant="outline" size="sm" className="h-7" disabled={busy} onClick={onClearFilterEntry}>
              {tr("grants-clear")}
            </Button>
            <Button type="button" variant="ghost" size="sm" className="h-7" onClick={onCancelFilterEntry}>
              {tr("common-cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {/* Left: Primary record actions */}
          <div className="flex shrink-0 items-center gap-1">
            {recordAccess.canInsert && !viewingSavedVersion && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7"
                disabled={busy || !canCreateNew}
                onClick={() => onRunCommand("new")}
              >
                <Plus className="size-3.5" />
                {tr("record-command-new")}
              </Button>
            )}
            {onScanQr && recordAccess.canInsert && !viewingSavedVersion && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7"
                disabled={busy || !canScanQr}
                onClick={onScanQr}
              >
                <QrCode className="size-3.5" />
                {tr("qr-scan-action")}
              </Button>
            )}
            {/* The edit and read buttons share one cell as wide as the wider set, so saving never re-wraps the bar. */}
            <div className="grid">
              <div className={`col-start-1 row-start-1 flex items-center gap-1 ${editing || dirty ? "" : "invisible"}`}>
                <Button
                  type="button"
                  size="sm"
                  className="h-7"
                  disabled={busy || !dirty || viewingSavedVersion}
                  onClick={() => onRunCommand("save")}
                >
                  <Save className="size-3.5" />
                  {conflictReady ? tr("gui-retry-save") : tr("common-save")}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-7"
                  disabled={busy || !dirty || viewingSavedVersion}
                  onClick={() => onRunCommand("saveNext")}
                >
                  {tr("gui-save-next")}
                </Button>
                <div className="grid">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className={`col-start-1 row-start-1 h-7 ${dirty ? "" : "invisible"}`}
                    disabled={busy || viewingSavedVersion}
                    onClick={() => onRunCommand("discard")}
                  >
                    <RotateCcw className="size-3.5" />
                    {tr("common-discard")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className={`col-start-1 row-start-1 h-7 ${dirty ? "invisible" : ""}`}
                    onClick={() => onRunCommand("done")}
                  >
                    <Check className="size-3.5" />
                    {tr("record-command-done")}
                  </Button>
                </div>
              </div>
              <div className={`col-start-1 row-start-1 flex items-center gap-1 ${editing || dirty ? "invisible" : ""}`}>
                <Button
                  type="button"
                  size="sm"
                  className="h-7"
                  disabled={busy || !canEditCurrent}
                  onClick={() => onRunCommand("edit")}
                >
                  <Pencil className="size-3.5" />
                  {tr("gui-edit")}
                </Button>
                {form.id && recordAccess.canInsert && !viewingSavedVersion && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7"
                    disabled={!canDuplicate}
                    onClick={onDuplicate}
                  >
                    <Copy className="size-3.5" />
                    {tr("record-command-duplicate")}
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Center: Find, Filter & active filter chip */}
          <div className="flex min-w-0 items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7"
              disabled={busy}
              onClick={() => onRunCommand("find")}
            >
              <Search className="size-3.5" />
              {tr("record-command-find")}
            </Button>
            <Button
              type="button"
              variant={recordFilter || form.activeFilter ? "secondary" : "ghost"}
              size="sm"
              className="h-7"
              disabled={busy || viewingSavedVersion || filterDirty}
              aria-pressed={Boolean(recordFilter || form.activeFilter)}
              onClick={() => onRunCommand("filter")}
            >
              <Filter className="size-3.5" />
              {tr("gui-filter")}
            </Button>
            {recordFilter && (
              <span className="record-filter-chip text-xs">
                <span className="min-w-0 max-w-44 truncate">{recordFilterSummary(recordFilter)}</span>
                <button
                  type="button"
                  aria-label={tr("grants-clear")}
                  title={tr("grants-clear")}
                  disabled={busy || filterDirty}
                  onClick={onClearRecordFilter}
                >
                  <X className="size-3" />
                </button>
              </span>
            )}
            {documentsButton}
            {carrySettings}
          </div>

          {/* Right: Pager, View switcher, Columns, Inspector, Overflow */}
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            <div className="flex shrink-0 items-center gap-0.5">
              <Button
                type="button"
                tabIndex={editing ? -1 : undefined}
                variant="ghost"
                size="icon-sm"
                className="h-7 w-7"
                disabled={pagerEdgeDisabled || previousRecordDisabled}
                aria-label={tr("record-command-first")}
                title={tr("record-command-first")}
                onClick={() => onRunCommand("first")}
              >
                <ChevronsLeft className="size-3.5" />
              </Button>
              <Button
                type="button"
                tabIndex={editing ? -1 : undefined}
                variant="ghost"
                size="icon-sm"
                className="h-7 w-7"
                disabled={previousRecordDisabled}
                aria-label={tr("record-command-previous")}
                title={tr("record-command-previous")}
                onClick={() => onRunCommand("previous")}
              >
                <ChevronLeft className="size-4" />
              </Button>
              {jumpEditing ? (
                <form onSubmit={submitJump} className="flex items-center">
                  <Input
                    type="text"
                    inputMode="numeric"
                    value={jumpValue}
                    onChange={(event) => setJumpValue(event.target.value)}
                    onBlur={() => { setJumpEditing(false); setJumpValue(""); }}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        event.stopPropagation();
                        setJumpEditing(false);
                        setJumpValue("");
                      }
                    }}
                    autoFocus
                    aria-label={tr("record-jump-input-label")}
                    placeholder={form.id || "1"}
                    className="h-6 w-16 px-1.5 text-center font-mono text-xs"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  disabled={busy || viewingSavedVersion}
                  title={recordFilter ? filterPositionText : `${positionText} · ${tr("record-command-go-to")}`}
                  aria-label={tr("record-command-go-to")}
                  onClick={() => {
                    setJumpValue(recordFilter && form.currentPosition > 0 ? String(form.currentPosition) : form.id || "");
                    setJumpEditing(true);
                  }}
                  className="h-7 cursor-pointer rounded px-1.5 font-mono text-xs text-muted-foreground tabular-nums hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default disabled:hover:bg-transparent"
                >
                  {recordFilter ? filterPositionText : positionText}
                  {recordFilter && form.id && tablePosition ? ` (${tablePosition.current > 0 ? tablePosition.current : "—"}/${tablePosition.total})` : ""}
                </button>
              )}
              <Button
                type="button"
                tabIndex={editing ? -1 : undefined}
                variant="ghost"
                size="icon-sm"
                className="h-7 w-7"
                disabled={nextRecordDisabled}
                aria-label={tr("record-command-next")}
                title={tr("record-command-next")}
                onClick={() => onRunCommand("next")}
              >
                <ChevronRight className="size-4" />
              </Button>
              <Button
                type="button"
                tabIndex={editing ? -1 : undefined}
                variant="ghost"
                size="icon-sm"
                className="h-7 w-7"
                disabled={pagerEdgeDisabled || nextRecordDisabled}
                aria-label={tr("record-command-last")}
                title={tr("record-command-last")}
                onClick={() => onRunCommand("last")}
              >
                <ChevronsRight className="size-3.5" />
              </Button>
            </div>

            <RecordViewSwitcher viewMode={viewMode} disabled={busy} onSelectView={onSelectView} />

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

            <Button
              type="button"
              variant={panelOpen ? "secondary" : "ghost"}
              size="sm"
              className="h-7 gap-1.5"
              aria-pressed={panelOpen}
              aria-label={panelOpen ? tr("record-panel-hide") : tr("record-panel-show")}
              title={panelOpen ? tr("record-panel-hide") : tr("record-panel-show")}
              onClick={onTogglePanel}
            >
              <PanelRight className="size-3.5" />
              <span>{tr("record-inspector-toggle")}</span>
              {inspectorBadgeCount > 0 && (
                <Badge variant="outline" className="h-4 px-1 font-mono text-[11px] leading-none">
                  {inspectorBadgeCount}
                </Badge>
              )}
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="h-7 w-7"
                  aria-label={tr("record-more-actions")}
                  title={tr("record-more-actions")}
                >
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem disabled={busy || editing || dirty || viewingSavedVersion} onSelect={() => onRunCommand("refresh")}>
                  <RefreshCw />
                  {tr("common-refresh")}
                </DropdownMenuItem>
                {recordAccess.canUpdate && form.fields.some(field => isCompanyTable(field.linkTargetTable)) && (
                  <DropdownMenuItem disabled={busy || viewingSavedVersion} onSelect={onReviewCompanies}>
                    <Check />
                    {tr("registry-review-open")}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem disabled={!canSaveVersion} onSelect={() => onRunCommand("saveVersion")}>
                  <BookmarkCheck />
                  {tr("gui-save-version")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onOpenDataEntrySettings}>
                  <Settings2 />
                  {tr("settings-data-entry")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={!canDelete}
                  className="text-destructive-text focus:text-destructive-text"
                  onSelect={() => onRunCommand("delete")}
                >
                  <Trash2 />
                  {tr("td-tab-delete")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </>
      )}
    </div>
  );
}
