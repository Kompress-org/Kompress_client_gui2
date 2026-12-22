import { stateLabel, visibleIssue, ValueState } from "@/records/lib/calculationStates";
import { useEffect, useImperativeHandle, useMemo, useState, type ReactNode, type Ref, type RefObject } from "react";
import { BookOpen, ChevronDown, ChevronUp, FileText, History, Maximize2, Minimize2, Wrench, X } from "lucide-react";
import { translate as tr } from "@/i18n";
import { RecordDocumentsPanel } from "@/documents/components/RecordDocumentsPanel";
import { LedgerLineTable, LedgerTotals, type LedgerLine } from "@/modules/accounting/components/LedgerLines";
import { PostingTemplateDialog } from "@/modules/accounting/components/PostingTemplateDialog";
import type { AccountingRecordContext, AccountingTable } from "@/modules/accounting/lib/accountingWorkspace";
import type { JournalPreview } from "@/modules/accounting/lib/journalPreview";
import { RecordConversionDialog } from "@/modules/exchange_rates/components/RecordConversionDialog";
import { recordRates, waitingForRate } from "@/modules/exchange_rates/rateFields";
import { rateModeLabelKey } from "@/modules/exchange_rates/currencyConversion";
import { PriceFieldTools, SavedPricingHistory } from "@/modules/pricing/components/PriceFieldTools";
import type { useRecordPricing } from "@/modules/pricing/hooks/useRecordPricing";
import { priceColumn, type PricingRow } from "@/modules/pricing/lib/pricingState";
import { SalesRecordTools } from "@/modules/sales/SalesRecordTools";
import { RecordHistoryPanel } from "@/records/history/RecordHistoryPanel";
import type { ExactRecordTarget } from "@/records/lib/openExactRecord";
import type { FieldView } from "@/records/lib/recordEditorHelpers";
import type { FormStateShape } from "@/records/lib/state";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Placeholder } from "@/shared/layout/Placeholder";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { useEnabledModules } from "@/workspace/useModuleConfiguration";

type InspectorTab = "ledger" | "tools" | "documents" | "history";

export type RecordInspectorHandle = {
  selectTab: (tab: "ledger" | "documents") => void;
};

export type RecordInspectorPanelProps = {
  ref?: Ref<RecordInspectorHandle>;
  profile: string;
  table: string;
  form: FormStateShape;
  fieldViews: FieldView[];
  panelOpen: boolean;
  isPhone: boolean;
  sidePanelRef: RefObject<HTMLElement | null>;
  sidePanelSections: string;
  accountingTools: ReactNode;
  accountingContext?: AccountingRecordContext;
  accountingTable?: AccountingTable | null;
  busy: boolean;
  editing: boolean;
  dirty: boolean;
  gridDirty: boolean;
  viewingSavedVersion: boolean;
  mutationGuard: string | null;
  recordAccess: { canInsert: boolean; canUpdate: boolean };
  recordDataRevision: number;
  error: string;
  rateChoiceRequest: number;
  tableHasLedger: boolean;
  tableHasConversion: boolean;
  pricing: ReturnType<typeof useRecordPricing>;
  pricingRow: PricingRow;
  pricingBaseline: PricingRow;
  ledgerFullscreen: boolean;
  ledgerSearch: string;
  normalizedLedgerSearch: string;
  journalLoading: boolean;
  journalError: string;
  journalPreview: JournalPreview | null;
  ledgerNotPosted: boolean;
  ledgerMatchesCurrent: boolean;
  ledgerBalanced: boolean;
  visibleJournalLines: LedgerLine[];
  onSetPanelOpen: (updater: (open: boolean) => boolean) => void;
  onSetLedgerFullscreen: (updater: (open: boolean) => boolean) => void;
  onSetLedgerSearch: (value: string) => void;
  onSalesBusyChange: (saving: boolean) => void;
  onSalesReload: () => Promise<void>;
  onPostingApplied: (id?: string) => Promise<void>;
  onConversionSave: (expectedAffectedProfiles: string[] | null, refreshRateColumns?: string[]) => Promise<boolean | void>;
  onOpenVersion: (target: ExactRecordTarget) => void;
  onOpenRoute: (path: string) => void;
};

export function RecordInspectorPanel({
  profile,
  table,
  form,
  fieldViews,
  panelOpen,
  ref,
  isPhone,
  sidePanelRef,
  sidePanelSections,
  accountingTools,
  accountingContext,
  accountingTable,
  busy,
  editing,
  dirty,
  gridDirty,
  viewingSavedVersion,
  mutationGuard,
  recordAccess,
  recordDataRevision,
  error,
  rateChoiceRequest,
  tableHasLedger,
  tableHasConversion,
  pricing,
  pricingRow,
  pricingBaseline,
  ledgerFullscreen,
  ledgerSearch,
  normalizedLedgerSearch,
  journalLoading,
  journalError,
  journalPreview,
  ledgerNotPosted,
  ledgerMatchesCurrent,
  ledgerBalanced,
  visibleJournalLines,
  onSetPanelOpen,
  onSetLedgerFullscreen,
  onSetLedgerSearch,
  onSalesBusyChange,
  onSalesReload,
  onPostingApplied,
  onConversionSave,
  onOpenVersion,
  onOpenRoute,
}: RecordInspectorPanelProps) {
  const enabledModules = useEnabledModules(profile);
  const salesEnabled = enabledModules.includes("sales");
  const hasTools = Boolean(
    accountingContext
    || accountingTable?.kind === "posting"
    || tableHasLedger
    || tableHasConversion
    || pricing.bindings.length > 0
    || (form.id && (pricing.history.length > 0 || pricing.historyError))
    || (salesEnabled && form.id),
  );

  const tabs = useMemo(() => {
    const list: Array<{ id: InspectorTab; label: string; icon: ReactNode }> = [];
    if (tableHasLedger) list.push({ id: "ledger", label: tr("record-inspector-tab-ledger"), icon: <BookOpen className="size-3.5" /> });
    if (hasTools) list.push({ id: "tools", label: tr("record-inspector-tab-tools"), icon: <Wrench className="size-3.5" /> });
    list.push({ id: "documents", label: tr("record-inspector-tab-documents"), icon: <FileText className="size-3.5" /> });
    list.push({ id: "history", label: tr("record-inspector-tab-history"), icon: <History className="size-3.5" /> });
    return list;
  }, [hasTools, tableHasLedger]);

  const [activeTab, setActiveTab] = useState<InspectorTab>(() => (tableHasLedger ? "ledger" : hasTools ? "tools" : "documents"));
  useImperativeHandle(ref, () => ({ selectTab: setActiveTab }), []);
  const effectiveTab: InspectorTab = tabs.some((tab) => tab.id === activeTab)
    ? activeTab
    : tabs[0]?.id ?? "documents";

  // Editing a priced table switches to Tools so price choices are immediately visible.
  useEffect(() => {
    if (editing && pricing.bindings.length > 0) setActiveTab("tools");
  }, [editing, pricing.bindings.length]);

  const toolsContent = (
    <div hidden={effectiveTab !== "tools"} className={effectiveTab === "tools" ? "flex flex-col gap-2.5 p-3" : "hidden"}>
      {accountingTools}
      <SalesRecordTools
        form={form}
        disabled={busy || editing || dirty || gridDirty || viewingSavedVersion}
        onBusyChange={onSalesBusyChange}
        onReload={onSalesReload}
      />
      {accountingTable?.kind === "posting" && !viewingSavedVersion && (
        <div className="flex flex-wrap justify-end gap-2">
          <PostingTemplateDialog
            profile={profile}
            table={table}
            disabled={busy || editing || dirty || gridDirty || !!mutationGuard || !recordAccess.canInsert}
            onApplied={onPostingApplied}
          />
        </div>
      )}
      {recordRates(form.fields).map(({ selection, members, mode, rate }) => {
        const selected = mode && form.values[form.fields.indexOf(mode)];
        const saved = (key: string) => form.baselineValues[form.fields.findIndex((f) => f.dataKey === key)] ?? "";
        const accepted = saved(selection.dataKey);
        const appliedRate = fieldViews[form.fields.indexOf(selection)]?.appliedRate;
        const issue = visibleIssue(form.fieldStates, selection.dataKey, false);
        const waiting = issue ? issue.state === ValueState.Waiting : form.id && waitingForRate(form.fields, selection, saved);
        return <section key={selection.dataKey} className="space-y-1 rounded-md border p-3 text-sm [overflow-wrap:anywhere]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-medium">{selection.originalDisplayName}</h3>
            <Badge variant="outline">{rate.target_currency}</Badge>
          </div>
          {appliedRate && <p>{appliedRate}</p>}
          {!rate.owner_rate_column && selected && <p>{tr(rateModeLabelKey(selected))}</p>}
          {rate.owner_rate_column && <p>{tr("builder-rate-owner", { name: rate.owner_rate_column })}</p>}
          {members.length > 0 && <p className="text-muted-foreground">{members.map((field) => field.dataKey).join(", ")}</p>}
          {issue ? <p className={waiting ? "text-warning-text" : "text-destructive-text"}>{stateLabel(issue, tr)}</p>
            : waiting && <p className="text-warning-text">{tr(rate.owner_rate_column ? "fx-wait-owner" : "fx-rate-waiting")}</p>}
          {form.id && editing && !viewingSavedVersion && !rate.owner_rate_column && (accepted || waiting) && (
            <Button type="button" size="sm" variant="outline" disabled={busy || gridDirty || !!mutationGuard || !recordAccess.canUpdate}
              onClick={() => void onConversionSave(null, [selection.dataKey])}>
              {tr(accepted ? "fx-refresh-review" : "fx-review-title")}
            </Button>
          )}
        </section>;
      })}
      {/* Outside edit mode a disabled copy keeps its place, so saving does not pull the tools below it up. */}
      {(tableHasLedger || tableHasConversion) && !viewingSavedVersion && (
        <div className="flex justify-end">
          {editing ? <RecordConversionDialog
            key={`${form.id}:${form.rowRevision}`}
            profile={profile}
            table={table}
            recordId={form.id}
            disabled={busy || !!mutationGuard || (form.id ? !recordAccess.canUpdate : !recordAccess.canInsert)}
            saveError={error}
            openRequest={rateChoiceRequest}
            onSave={onConversionSave}
          /> : <Button variant="outline" size="sm" disabled>{tr("conversion-confirm-save")}</Button>}
        </div>
      )}
      {pricing.bindings.map((binding) => {
        const priceField = fieldViews.find((f) => f.def.dataKey === priceColumn(binding));
        return priceField && (
          <PriceFieldTools
            key={binding.id}
            label={pricing.bindings.length > 1 ? priceField.def.originalDisplayName : undefined}
            pricing={pricing}
            binding={binding}
            row={pricingRow}
            baseline={pricingBaseline}
            existing={!!form.id}
            editing={editing && !viewingSavedVersion}
            disabled={busy || priceField.def.isComputed || priceField.filterLocked}
          />
        );
      })}
      {form.id && !pricing.bindings.length && (pricing.history.length > 0 || pricing.historyError) && <SavedPricingHistory pricing={pricing} />}
    </div>
  );

  return (
    <>
      <aside ref={sidePanelRef} className="record-side" hidden={!panelOpen}>
        <div className={isPhone ? "contents" : "flex shrink-0 items-center border-b bg-muted pr-2"}>
          <div role="tablist" aria-label={tr("record-inspector-tabs")} className={isPhone ? "flex shrink-0 items-center gap-0.5 border-b bg-muted px-2 py-1.5" : "flex min-w-0 flex-1 flex-wrap items-center gap-0.5 px-2 py-1.5"}>
            {tabs.map((tab) => {
              const selected = effectiveTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring ${selected ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
          {!isPhone && (
            <Button type="button" variant="ghost" size="icon-sm" aria-label={tr("record-panel-hide")}
              title={tr("record-panel-hide")} onClick={() => onSetPanelOpen(() => false)}>
              <X />
            </Button>
          )}
        </div>

        {/* Keep Tools mounted even on other tabs so AccountingRecordTools period checks and conversion dialogs remain live. */}
        {toolsContent}

        {tableHasLedger && (
          <aside
            hidden={effectiveTab !== "ledger" && !ledgerFullscreen}
            data-fullscreen={ledgerFullscreen || undefined}
            className={`record-ledger-panel flex min-h-0 flex-col bg-card ${journalLoading ? "[&>*:not(:first-child)]:opacity-50" : ""}`}
            aria-label={tr("gui-ledger-2")}
          >
            <div className="flex min-h-9 flex-wrap items-center gap-2 border-b bg-muted px-4 py-2">
              <h2 className={isPhone ? "text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground" : "text-sm font-semibold"}>
                {tr(isPhone ? "gui-ledger-2" : "record-ledger-preview")}
              </h2>
              {ledgerFullscreen && (
                <Input
                  value={ledgerSearch}
                  onChange={(event) => onSetLedgerSearch(event.target.value)}
                  placeholder={tr("record-ledger-search")}
                  className="h-8 min-w-[14rem] flex-1 sm:max-w-md max-md:order-last max-md:min-w-0 max-md:basis-full"
                  autoFocus
                />
              )}
              <div className={isPhone ? "ml-auto flex items-center gap-1.5" : "ml-auto flex flex-wrap items-center justify-end gap-1.5"}>
                {dirty && journalPreview && (
                  <Badge variant="outline" className="text-xs">{tr("record-ledger-saved")}</Badge>
                )}
                {ledgerBalanced && (
                  <Badge variant="secondary" className="text-xs text-success-text">
                    {tr("record-ledger-balanced")}
                  </Badge>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="h-7 w-7 [@media(pointer:coarse)]:size-11"
                  aria-label={ledgerFullscreen ? tr("record-ledger-exit-fullscreen") : tr("record-ledger-fullscreen")}
                  title={ledgerFullscreen ? tr("record-ledger-exit-fullscreen") : tr("record-ledger-fullscreen")}
                  onClick={() => onSetLedgerFullscreen((open) => !open)}
                >
                  {ledgerFullscreen ? <Minimize2 /> : <Maximize2 />}
                </Button>
              </div>
            </div>

            <div className="record-ledger-content min-h-0 flex-1 p-4">
              {journalLoading && !journalPreview ? (
                <Placeholder className="text-xs">
                  {tr("gui-loading-journal")}
                </Placeholder>
              ) : journalError ? (
                <ErrorAlert descriptionClassName="break-words text-xs">{journalError}</ErrorAlert>
              ) : ledgerNotPosted ? (
                <div className="py-10 text-center">
                  <Badge variant="secondary">{tr("gui-not-posted")}</Badge>
                </div>
              ) : !ledgerMatchesCurrent || !journalPreview ? (
                <Placeholder className="text-xs">
                  {tr("record-ledger-after-save")}
                </Placeholder>
              ) : (
                <div className={isPhone ? "space-y-4 text-xs" : "space-y-3 text-sm"}>
                  {(journalPreview.name || journalPreview.periodStart || journalPreview.currency) && (
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
                      {journalPreview.name && (
                        <span className="truncate font-medium text-foreground">
                          {journalPreview.name}
                        </span>
                      )}
                      {journalPreview.periodStart && (
                        <span>{journalPreview.periodStart} – {journalPreview.periodEnd}</span>
                      )}
                      {journalPreview.currency && (
                        <span>{journalPreview.currency}</span>
                      )}
                      {journalPreview.closed && (
                        <Badge variant="outline" className="text-xs">{tr("msg-closed")}</Badge>
                      )}
                    </div>
                  )}

                  <LedgerLineTable
                    lines={visibleJournalLines}
                    emptyLabel={normalizedLedgerSearch ? tr("record-ledger-no-search-results") : tr("gui-no-active-lines")}
                  />
                </div>
              )}
            </div>

            {journalPreview && ledgerMatchesCurrent && !journalError && (
              <LedgerTotals totalDebit={journalPreview.totalDebit} totalCredit={journalPreview.totalCredit} balance={journalPreview.balance} />
            )}
          </aside>
        )}

        {effectiveTab === "documents" && (
          <RecordDocumentsPanel
            key={`${form.id}:${form.rowRevision}`}
            profile={profile}
            table={table}
            recordId={form.id}
            disabled={busy || editing || dirty || gridDirty || viewingSavedVersion}
            onOpenRoute={onOpenRoute}
          />
        )}

        {effectiveTab === "history" && (
          <RecordHistoryPanel
            profile={profile}
            table={table}
            recordId={form.id}
            busy={busy}
            recordDataRevision={recordDataRevision}
            onOpenVersion={onOpenVersion}
          />
        )}
      </aside>
      {/* Phones only, and only while the panel has something to show: switches between the fields and the panel. */}
      <div className="record-side-bar hidden">
        <Button type="button" variant="ghost" size="sm" className="w-full [@media(pointer:coarse)]:min-h-11" aria-expanded={panelOpen} onClick={() => onSetPanelOpen((open) => !open)}>
          {panelOpen ? <ChevronDown /> : <ChevronUp />}
          <span className="min-w-0 truncate">{panelOpen ? tr("record-panel-hide") : sidePanelSections || tr("record-panel-show")}</span>
        </Button>
      </div>
    </>
  );
}
