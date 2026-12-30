import { useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  FileText,
  Filter,
  LayoutList,
  Pencil,
  Plus,
  QrCode,
  RotateCcw,
  Save,
  Search,
  Table2,
  Workflow,
  X,
} from "lucide-react";
import { isCompanyTable } from "@/records/lib/companies";
import { translate as tr } from "@/i18n";
import { accountingLocation, type AccountingRecordContext } from "@/modules/accounting/lib/accountingWorkspace";
import { RecordActions } from "@/records/components/RecordActions";
import { OpenRecordMap, RecordMapButton } from "@/records/recordMap/entry";
import type { RecordCommand } from "@/records/components/RecordCommandBar";
import { RecordColumnsMenu } from "@/records/components/RecordColumnsMenu";
import type { RecordTabSwitcher } from "@/records/components/RecordTabs";
import type { NewerLinkedValues } from "@/records/lib/linkVersions";
import { recordFilterSummary, type ActiveRecordFilter, type FieldView, type RecordViewMode } from "@/records/lib/recordEditorHelpers";
import type { RecordVersion } from "@/records/lib/openExactRecord";
import type { FormStateShape } from "@/records/lib/state";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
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

function recordViews(): Array<{ value: RecordViewMode; label: string; icon: ReactNode }> {
  return [
    { value: "form", label: tr("record-view-form"), icon: <FileText className="size-3.5" /> },
    { value: "grid", label: tr("record-view-grid"), icon: <Table2 className="size-3.5" /> },
  ];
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
  const options = recordViews();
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
      <RecordMapButton />
    </div>
  );
}

export type RecordTopBarProps = {
  profile: string;
  table: string;
  titleText: string;
  desktopTools: HTMLElement | null;
  commands: RecordCommand[];
  onOpenCommands: () => void;
  onOpenDataMenu: () => void;
  onOpenDocuments: () => void;
  onPreviewLedger?: () => void;
  recordLabel: string;
  savedVersion?: RecordVersion | null;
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
  recordAccess: { canInsert: boolean; canUpdate: boolean; canDelete: boolean };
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
  onLeaveRecord: (path: string | number) => void;
  onRunCommand: (id: string) => void;
  onSelectView: (view: RecordViewMode) => void;
  onTogglePanel: () => void;
  onDuplicate: () => void;
  onScanQr?: () => void;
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
  desktopTools,
  commands,
  onOpenCommands,
  onOpenDataMenu,
  onOpenDocuments,
  onPreviewLedger,
  recordLabel,
  savedVersion,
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
  onLeaveRecord,
  onRunCommand,
  onSelectView,
  onTogglePanel,
  onDuplicate,
  onScanQr,
  onReviewCompanies,
  onOpenDataEntrySettings,
  onClearFilterEntry,
  onCancelFilterEntry,
  onClearRecordFilter,
}: RecordTopBarProps) {
  const openMap = useContext(OpenRecordMap);
  const factsByKey = Object.fromEntries(fieldViews.map((f) => [f.def.dataKey, f.facts]));
  const handleResetByKey = (dataKey: string) => {
    const f = fieldViews.find((view) => view.def.dataKey === dataKey);
    if (f && canResetOverride(f) && !busy) onResetOverride(f.index);
  };

  const canEditCurrent = !viewingSavedVersion && (form.id ? recordAccess.canUpdate : recordAccess.canInsert);
  const canCreateNew = !viewingSavedVersion && recordAccess.canInsert && !editing && !(!form.id && form.hasUnsavedChanges);
  const canScanQr = canCreateNew || (!viewingSavedVersion && recordAccess.canInsert && editing && !form.id);
  const canDuplicate = Boolean(form.id) && !viewingSavedVersion && recordAccess.canInsert && !editing && !dirty && !busy;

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
            <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1">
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
              <RecordMapButton compact />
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
                valueOverrides={form.valueOverrides}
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

  const heading = recordLabel || (form.id ? `#${form.id}` : tr("record-grid-new-row"));
  const filterActive = !viewingSavedVersion && Boolean(recordFilter || form.activeFilter);
  const tools = (
    <>
      <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => onRunCommand("find")}>
        <Search />{tr("record-command-find")}
      </Button>
      {recordAccess.canInsert && !viewingSavedVersion && (
        <Button type="button" variant="ghost" size="sm" disabled={busy || !canCreateNew} onClick={() => onRunCommand("new")}>
          <Plus />{tr("record-command-new")}
        </Button>
      )}
      <RecordActions
        badgeCount={inspectorBadgeCount}
        actions={() => [
          ...commands.filter(({ id }) => {
            if (id === "view" || id === "panel") return false;
            if (id === "edit") return !editing;
            if (id === "done") return editing;
            if (id === "save" || id === "saveNext" || id === "discard" || id === "discardPrevious") return editing || dirty;
            return true;
          }).map((command) => ({ ...command, run: () => onRunCommand(command.id) })),
          ...(form.id && recordAccess.canInsert && !viewingSavedVersion ? [
            { id: "duplicate", label: tr("record-command-duplicate"), disabled: !canDuplicate, run: onDuplicate },
          ] : []),
          ...(recordAccess.canUpdate && form.fields.some(field => isCompanyTable(field.linkTargetTable)) ? [
            { id: "review", label: tr("registry-review-open"), disabled: busy || viewingSavedVersion, run: onReviewCompanies },
          ] : []),
          { id: "documents", label: tr("record-inspector-tab-documents"), group: "inspector", run: onOpenDocuments },
          ...(onPreviewLedger ? [
            { id: "ledger", label: tr("record-ledger-preview"), group: "inspector" as const, run: onPreviewLedger },
          ] : []),
          { id: "panel", label: panelOpen ? tr("record-panel-hide") : tr("record-panel-show"), group: "inspector",
            keys: commands.find(c => c.id === "panel")?.keys, run: onTogglePanel },
          ...recordViews().map(({ value, label }) => ({
            id: value, label, group: "view" as const, selected: value === viewMode,
            keys: value === "grid" ? commands.find(c => c.id === "view")?.keys : undefined,
            disabled: busy, run: () => onSelectView(value),
          })),
          ...(openMap ? [{ id: "map", label: tr("record-map-view"), group: "view" as const, run: () => openMap() }] : []),
          { id: "dataMenu", label: tr("data-menu-title"), group: "view", run: onOpenDataMenu },
          { id: "settings", label: tr("settings-data-entry"), group: "view", run: onOpenDataEntrySettings },
          { id: "commands", label: tr("record-all-commands"), group: "view", run: onOpenCommands },
        ]}
        columns={(close) => (
          <RecordColumnsMenu
            fields={form.fields}
            triggerClassName="h-8 border-0 bg-transparent px-2 shadow-none"
            activeDataKey={activeField?.def.dataKey}
            onSelectField={(index) => { close(); onSelectField(index); }}
            valuesByKey={fieldValuesByKey}
            linkDisplayByKey={fieldLinkDisplayByKey}
            modifiedKeys={modifiedFieldKeys}
            resolvedLinks={form.resolvedLinks}
            newerLinksByColumn={newerLinksByColumn}
            valueOverrides={form.valueOverrides}
            carry={form.carry}
            factsByKey={factsByKey}
            onResetOverride={handleResetByKey}
          />
        )}
      />
    </>
  );

  return (
    <div className={filterEntryActive ? "record-topline flex-wrap gap-y-1.5 border-b bg-card" : "record-form-toolbar mx-2 flex shrink-0 flex-wrap items-center gap-2 border-b px-2 py-4"}>
      {reportReturn?.profile === profile && typeof reportReturn.path === "string" && reportReturn.path.startsWith("/analytics?report=") && typeof reportReturn.title === "string" && (
        <Button variant="ghost" size="sm" className="h-7 min-w-0 max-w-full" onClick={() => onLeaveRecord(-1)}>
          <ArrowLeft />
          <span className="truncate">{tr("reports-back-report", { report: reportReturn.title })}</span>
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
          {desktopTools && createPortal(tools, desktopTools)}
          <div className="flex min-w-0 flex-1 basis-36 items-center gap-2">
            <h1 className="min-w-0 truncate text-xl font-semibold" title={heading}>{heading}</h1>
            {recordLabel && form.id && <span className="shrink-0 font-mono text-xs text-muted-foreground">#{form.id}</span>}
          </div>
          {dirty && <span className="text-xs text-warning-text">{tr("record-buffer-unsaved")}</span>}
          {viewingSavedVersion && (
            <Badge variant="secondary" className="font-mono text-xs">
              {savedVersion ? tr("dynamic-saved-version", { version: savedVersion }) : tr("gui-saved-version")}
            </Badge>
          )}
          {filterActive && (
            recordFilter ? (
              <span className="record-filter-chip text-xs">
                <span className="min-w-0 max-w-44 truncate">{recordFilterSummary(recordFilter)}</span>
                <button type="button" aria-label={tr("grants-clear")} title={tr("grants-clear")}
                  disabled={busy || filterDirty} onClick={onClearRecordFilter}><X className="size-3" /></button>
              </span>
            ) : (
              <Button type="button" variant="secondary" size="sm" disabled={busy || filterDirty} onClick={() => onRunCommand("filter")}>
                <Filter />{tr("record-header-filter-active")}
              </Button>
            )
          )}
          {carrySettings}
          <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
            {onScanQr && recordAccess.canInsert && !viewingSavedVersion && (
              <Button type="button" variant="outline" size="sm" disabled={busy || !canScanQr} onClick={onScanQr}>
                <QrCode />{tr("qr-scan-action")}
              </Button>
            )}
            {onPreviewLedger && (
              <Button type="button" variant="ghost" size="sm" onClick={onPreviewLedger}>
                <BookOpen />{tr("record-ledger-preview")}
              </Button>
            )}
            {documentsButton}
            {editing || dirty ? (
              <>
                {dirty ? (
                  <Button type="button" size="sm" variant="outline" disabled={busy || viewingSavedVersion} onClick={() => onRunCommand("discard")}>
                    <RotateCcw />{tr("common-discard")}
                  </Button>
                ) : (
                  <Button type="button" size="sm" variant="outline" onClick={() => onRunCommand("done")}>
                    <Check />{tr("record-command-done")}
                  </Button>
                )}
                <Button type="button" size="sm" variant="outline" disabled={busy || !dirty || viewingSavedVersion} onClick={() => onRunCommand("saveNext")}>
                  {tr("gui-save-next")}
                </Button>
                <Button type="button" size="sm" className="bg-statusline-insert text-statusline-insert-foreground"
                  disabled={busy || !dirty || viewingSavedVersion} onClick={() => onRunCommand("save")}>
                  <Save />{conflictReady ? tr("gui-retry-save") : tr("common-save")}
                </Button>
              </>
            ) : (
              <Button type="button" size="sm" disabled={busy || !canEditCurrent} onClick={() => onRunCommand("edit")}>
                <Pencil />{tr("gui-edit")}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

type RecordNavigationProps = Pick<RecordTopBarProps,
  "viewMode" | "busy" | "editing" | "viewingSavedVersion" | "form" | "recordFilter" | "onRunCommand" | "onSelectView"
> & {
  fieldPosition?: string;
  tablePosition: { current: number; total: number } | null;
  positionText: string;
  filterPositionText: string;
  previousRecordDisabled: boolean;
  nextRecordDisabled: boolean;
  onJumpToRow: (target: string) => void;
};

export function RecordNavigation({
  viewMode, busy, editing, viewingSavedVersion, form, recordFilter, onRunCommand, onSelectView, tablePosition,
  fieldPosition, positionText, filterPositionText, previousRecordDisabled, nextRecordDisabled, onJumpToRow,
}: RecordNavigationProps) {
  const openMap = useContext(OpenRecordMap);
  const [jumpEditing, setJumpEditing] = useState(false);
  const [jumpValue, setJumpValue] = useState("");
  useEffect(() => {
    if (editing || viewingSavedVersion) setJumpEditing(false);
  }, [editing, viewingSavedVersion]);

  function submitJump(event: FormEvent) {
    event.preventDefault();
    const cleaned = jumpValue.trim();
    setJumpEditing(false);
    setJumpValue("");
    if (/^[1-9]\d*$/.test(cleaned)) onJumpToRow(cleaned);
  }

  const table = recordFilter && form.id ? tablePosition : null;
  const position = (recordFilter ? filterPositionText : positionText)
    + (table ? ` (${table.current > 0 ? table.current : "—"}/${table.total})` : "");
  // Size the slot for the last position in each range, including the translated match count.
  const largest = Math.max(form.currentPosition, form.totalCount);
  const slot = !form.id || viewingSavedVersion ? position : recordFilter
    ? tr("record-filter-position", { position: largest, count: form.totalCount })
      + (table ? ` (${Math.max(table.current, table.total)}/${table.total})` : "")
    : `${largest}/${form.totalCount}`;

  return (
    <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-0.5">
      {fieldPosition && <span className="mr-3 hidden border-r pr-4 font-mono text-xs xl:inline">{fieldPosition}</span>}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="sm" className="h-7" disabled={busy} aria-label={tr("record-view-switcher")}>
            <Columns2 />{tr("record-command-group-view")}<ChevronDown />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {recordViews().map(({ value, label, icon }) => (
            <DropdownMenuItem key={value} onSelect={() => onSelectView(value)}>
              {icon}{label}{viewMode === value && <Check className="ml-auto" />}
            </DropdownMenuItem>
          ))}
          {openMap && <DropdownMenuItem onSelect={() => openMap()}>
            <Workflow className="size-3.5" />{tr("record-map-view")}
          </DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="mx-1.5 h-4 border-r" />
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
      <div className="relative grid max-w-full font-mono text-xs tabular-nums">
        <span aria-hidden="true" className="invisible col-start-1 row-start-1 min-h-7 min-w-16 select-none px-1.5">{slot}</span>
        {jumpEditing ? (
          <form onSubmit={submitJump} className="absolute inset-0 flex items-center justify-center">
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
            className="col-start-1 row-start-1 min-h-7 cursor-pointer rounded px-1.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default disabled:hover:bg-transparent"
          >
            {position}
          </button>
        )}
      </div>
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
    </div>
  );
}
