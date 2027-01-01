import { Toolbar } from "@/shared/layout/Toolbar";
import { formatTemporal } from "@/shared/temporal/temporal";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, SlidersHorizontal, X } from "lucide-react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { reportingApi } from "@/reporting/api";
import { selectionConfirmation } from "@/reporting/lib/reportConfirmation";
import type { Int64 } from "@/shared/utils/int64";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { accountingApi } from "@/modules/accounting/api";
import { useAuth } from "@/auth/store";
import { useWorkspace } from "@/workspace/store";
import { useTranslation, translateError } from "@/i18n";
import { ChoiceField, ChoiceOption, ToggleField } from "./EditorFields";
import { Card, CardContent } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Hint } from "@/shared/ui/hint";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import type { AccountingPeriod } from "@/modules/accounting/lib/accounting";
import { ReportPanelView } from "./ReportPanelView";
import { ReportFilterInput } from "./ReportFilterInput";
import { ReportPeriodInput } from "./ReportPeriodInput";
import { ReportViewPeriod } from "./ReportViewPeriod";
import { useReportResults } from "./useReportResults";
import { executionSource, ExecutionPurpose, ReadMode, type Asset, type Cell, type DashboardFilter, type Panel, type PanelPreference, type ParameterBinding, type PersonalView, type ViewPeriod } from "@/reporting/lib/contracts";
import { datasetViewPeriod } from "@/reporting/lib/viewPeriod";
import { actionFilters, lookupChoices, mergeFilters, resultCsv, scalarText } from "@/reporting/lib/runtime";
import { bindingText, inheritedPeriod, periodKeys, readRange, resolvedFilters, restoreView, sameFilters, selectionValid, type ViewerSelection } from "@/reporting/lib/viewer";
import { uiText } from "@/shared/utils/uiText";
import { Placeholder } from "@/shared/layout/Placeholder";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { changedPanelCount } from "@/reporting/lib/draftChanges";

type Props = { asset: Asset; refresh: number; refreshing?: boolean; refreshContainer?: HTMLElement | null; preview?: boolean; initialFilters?: ParameterBinding[]; initialSelection?: ViewerSelection; onSelectionChange?: (selection: ViewerSelection) => void; onViewPeriodChange?: (period: ViewPeriod | null) => void; onRefresh: () => void; onOpen: (asset: Asset, filters: ParameterBinding[]) => void };

export function DashboardViewer({ asset, refresh, refreshing = false, refreshContainer, preview = false, initialFilters = [], initialSelection, onSelectionChange, onViewPeriodChange, onRefresh, onOpen }: Props) {
  const { t, language } = useTranslation();
  const filterFormId = useId();
  const layoutControlsId = useId();
  const timezone = useAuth((state) => state.timezone);
  const navigate = useNavigate();
  const location = useLocation();
  const dashboard = "Dashboard" in asset.definition.content ? asset.definition.content.Dashboard : null;
  const [periodOverride, setPeriodOverride] = useState<{ version: Int64; value: ViewPeriod | null }>({ version: asset.version, value: null });
  const canViewPeriod = !!dashboard?.panels.some((panel) => asset.datasets.find((snapshot) => snapshot.dataset_id === panel.dataset_id)?.definition.view_date);
  const viewPeriod = canViewPeriod && periodOverride.version === asset.version ? periodOverride.value : null;
  const changeViewPeriod = (value: ViewPeriod | null) => setPeriodOverride({ version: asset.version, value });
  useEffect(() => { onViewPeriodChange?.(viewPeriod); }, [viewPeriod, onViewPeriodChange]);
  useEffect(() => () => onViewPeriodChange?.(null), [onViewPeriodChange]);
  const [selection, setSelection] = useState<ViewerSelection>(() => {
    const restored = dashboard ? restoreView(dashboard, { filters: initialSelection?.filters ?? initialFilters, panels: initialSelection?.panels ?? [] }, timezone) : { filters: [], panels: [] };
    return { filters: restored.filters, draft: dashboard && initialSelection?.version === asset.version ? resolvedFilters(dashboard, initialSelection.draft, timezone) : restored.filters,
      panels: restored.panels, selectedView: initialSelection?.selectedView ?? "", viewTitle: initialSelection?.viewTitle ?? "",
      purpose: preview ? ExecutionPurpose.Preview : initialSelection?.version === asset.version ? initialSelection.purpose : ExecutionPurpose.View,
      action: initialSelection?.version === asset.version ? initialSelection.action : { panel_id: "", action_index: 0 }, version: asset.version };
  });
  const { filters, draft, panels: preferences, selectedView, viewTitle, purpose, action } = selection;
  const restoreLayout = useDraftAction([asset, preferences]);
  const [lookupFilters, setLookupFilters] = useState(draft);
  useEffect(() => {
    const timer = window.setTimeout(() => setLookupFilters(draft), 250);
    return () => window.clearTimeout(timer);
  }, [draft]);
  const update = (change: Partial<ViewerSelection>) => setSelection((current) => ({ ...current, ...change }));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(() => dashboard && initialSelection && restoreView(dashboard, { filters: initialSelection.filters, panels: initialSelection.panels }, timezone).changed ? t("reports-selection-review") : "");
  const [busy, setBusy] = useState(false);
  const [views, setViews] = useState<PersonalView[]>([]);
  const [customizing, setCustomizing] = useState(false);
  const [moreFilters, setMoreFilters] = useState(false);
  const [invalidFilters, setInvalidFilters] = useState<Record<string, boolean>>({});
  const [periodValid, setPeriodValid] = useState(true);
  const [filterGeneration, setFilterGeneration] = useState(0);
  const [needsReview, setNeedsReview] = useState(() => !!dashboard && !!initialSelection && restoreView(dashboard, { filters: initialSelection.filters, panels: initialSelection.panels }, timezone).changed);
  const [drillHistory, setDrillHistory] = useState<ViewerSelection[]>([]);
  const [periods, setPeriods] = useState<AccountingPeriod[]>([]);
  const [periodLoading, setPeriodLoading] = useState(() => !!dashboard?.period && "AccountingPeriodFilter" in dashboard.period.selection);
  const [periodError, setPeriodError] = useState("");
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { onSelectionChange?.(selection); }, [selection, onSelectionChange]);
  const reference = { profile_name: asset.profile_name, asset_id: asset.summary.id };
  const panelIds = dashboard?.panels.filter((panel) => !preferences.find((item) => item.panel_id === panel.id)?.hidden).map((panel) => panel.dataset_id) ?? [];
  const lookupIds = dashboard?.filters.flatMap((filter) => filter.parameter.lookup ? [filter.parameter.lookup.dataset_id] : []) ?? [];
  const periodSelection = dashboard?.period?.selection;
  const accounting = !!periodSelection && "AccountingPeriodFilter" in periodSelection;
  const knownPeriod = (bindings: ParameterBinding[]) => !periodSelection || !("AccountingPeriodFilter" in periodSelection) || periods.some((period) => period.id === bindingText(bindings, periodSelection.AccountingPeriodFilter));
  const runnable = !!dashboard && selectionValid(dashboard, filters) && knownPeriod(filters) && !needsReview && selection.version === asset.version;
  const pending = !sameFilters(draft, filters) || Object.values(invalidFilters).some(Boolean) || !periodValid || needsReview;
  const results = useReportResults(asset, panelIds, filters, purpose, refresh, action, runnable, viewPeriod);
  const choices = useReportResults(asset, lookupIds, lookupFilters, purpose, refresh, action);
  const lookupPending = !sameFilters(lookupFilters, draft);
  const savedView = views.find(view => view.id === selectedView);
  const guardSelection = useGuardedAction(asset.profile_name, asset.summary.id, asset.version, savedView, selection, pending, runnable, busy);

  useEffect(() => {
    if (!dashboard || selection.version === asset.version) return;
    const applied = restoreView(dashboard, { filters, panels: preferences }, timezone);
    const edited = restoreView(dashboard, { filters: draft, panels: preferences }, timezone);
    const previousAction = dashboard.panels.find((panel) => panel.id === action.panel_id)?.actions[action.action_index]?.target;
    const keepAction = !!previousAction && "Filter" in previousAction;
    update({ filters: applied.filters, draft: edited.filters, panels: applied.panels, version: asset.version, purpose: keepAction ? purpose : preview ? ExecutionPurpose.Preview : ExecutionPurpose.View, action: keepAction ? action : { panel_id: "", action_index: 0 } });
    setNeedsReview(applied.changed || edited.changed); setDrillHistory([]); setInvalidFilters({}); setPeriodValid(true); setFilterGeneration((value) => value + 1);
    setNotice(t(applied.changed || edited.changed ? "reports-selection-review" : "reports-definition-updated"));
  }, [asset.version]);
  useEffect(() => {
    let current = true;
    if (!preview) void reportingApi.getReportPersonalViews(reference).then((response) => { if (current) setViews(response.views); }).catch((error) => { if (current) setError(translateError(error)); });
    return () => { current = false; };
  }, [asset.profile_name, asset.summary.id, asset.version, preview]);
  useEffect(() => {
    if (!accounting) return;
    let current = true;
    setPeriodLoading(true); setPeriodError("");
    void accountingApi.listAccountingPeriods(asset.profile_name).then((response) => { if (current) setPeriods(response.periods); })
      .catch((error) => { if (current) setPeriodError(translateError(error)); }).finally(() => { if (current) setPeriodLoading(false); });
    return () => { current = false; };
  }, [accounting, asset.profile_name, refresh]);
  useEffect(() => {
    if (!dashboard?.refresh_seconds || preview || pending || needsReview) return;
    const timer = window.setInterval(() => { if (!document.hidden && !busy) onRefresh(); }, dashboard.refresh_seconds * 1000);
    return () => window.clearInterval(timer);
  }, [dashboard?.refresh_seconds, preview, busy, pending, needsReview, onRefresh]);

  if (!dashboard) return <ErrorAlert>{t("reports-not-dashboard")}</ErrorAlert>;
  const normalPurpose = preview ? ExecutionPurpose.Preview : ExecutionPurpose.View;
  const clearAction = { panel_id: "", action_index: 0 };
  const apply = () => {
    if (Object.values(invalidFilters).some(Boolean) || !periodValid || !selectionValid(dashboard, draft) || !knownPeriod(draft)) return;
    if (!pending) { onRefresh(); return; }
    update({ filters: draft, purpose: normalPurpose, action: clearAction }); setNeedsReview(false); setDrillHistory([]); setError("");
  };
  const resetFilters = () => {
    changeViewPeriod(null);
    const defaults = resolvedFilters(dashboard, [], timezone);
    update({ filters: defaults, draft: defaults, selectedView: "", viewTitle: "", purpose: normalPurpose, action: clearAction });
    setNeedsReview(false); setDrillHistory([]); setInvalidFilters({}); setPeriodValid(true); setFilterGeneration((value) => value + 1);
  };
  const perform = async (operation: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try { await operation(); } catch (error) { if (alive.current) setError(translateError(error)); } finally { if (alive.current) setBusy(false); }
  };
  const exportPanel = (panel: Panel) => void perform(async () => {
    const viewingRange = datasetViewPeriod(asset.datasets.find((snapshot) => snapshot.dataset_id === panel.dataset_id)?.definition, viewPeriod);
    const result = await reportingApi.executeReportDataset({ asset: reference, source: executionSource(asset, preview), dataset_id: panel.dataset_id, filters, purpose: ExecutionPurpose.Export, ...action,
      view_period: viewingRange });
    if (!alive.current) return;
    if (result.truncated) throw new Error(t("reports-export-incomplete"));
    const range = viewingRange ?? (dashboard.period && "DateRange" in dashboard.period.selection ? readRange(dashboard.period.selection.DateRange, filters) : null);
    const period = range ? `${range.start}_${range.end}` : periodKeys(dashboard.period).map((key) => bindingText(filters, key)).filter(Boolean).join("_");
    const name = `${panel.title}${period ? `_${period}` : ""}`.replace(/[^\p{L}\p{N} _-]/gu, "_");
    const path = await save({ defaultPath: `${name}.csv`, filters: [{ name: "CSV", extensions: ["csv"] }] });
    if (path && alive.current) {
      const fields = panel.table_fields.length ? panel.table_fields : result.columns.map((column) => column.name);
      await writeTextFile(path, "\uFEFF" + resultCsv(result, fields));
      setNotice(t("reports-exported"));
    }
  });
  const act = (panel: Panel, index: number, row: Cell[]) => void perform(async () => {
    const target = panel.actions[index]?.target;
    const state = results[panel.dataset_id];
    if (!target || state?.status !== "ready") return;
    if ("Filter" in target) {
      const next = mergeFilters(filters, actionFilters(target.Filter.bindings, row, state.result.columns, dashboard));
      setDrillHistory((history) => [...history, selection]);
      update({ draft: next, filters: next, action: { panel_id: panel.id, action_index: index }, purpose: preview ? ExecutionPurpose.Preview : ExecutionPurpose.Drill });
      setFilterGeneration((value) => value + 1); setInvalidFilters({});
    } else if ("Record" in target) {
      const cell = row[state.result.columns.findIndex((column) => column.name === target.Record.id_field)];
      if (!cell || (cell.kind !== "integer" && cell.kind !== "unsigned") || !useWorkspace.getState().openExactRecord(asset.profile_name, target.Record.table_name, cell.value)) throw new Error(t("reports-invalid-record"));
      onSelectionChange?.(selection);
      navigate("/record", { state: { reportReturn: { path: `${location.pathname}${location.search}`, title: asset.summary.title, profile: asset.profile_name } } });
    } else {
      const destination = await reportingApi.getReportAsset({ profile_name: asset.profile_name, asset_id: target.Dashboard.dashboard_id }, ReadMode.Published);
      if (!alive.current) return;
      if (!("Dashboard" in destination.definition.content)) throw new Error(t("reports-not-dashboard"));
      const definition = destination.definition.content.Dashboard;
      const next = mergeFilters(inheritedPeriod(dashboard, definition, filters), actionFilters(target.Dashboard.bindings, row, state.result.columns, definition));
      onSelectionChange?.(selection); onOpen(destination, next);
    }
  });
  const saveView = (create = false) => {
    if (pending || !runnable || (!create && selectedView && !savedView)) return;
    const previous = create ? undefined : savedView;
    const request = previous ? selectionConfirmation(t, asset.summary.title, previous.title, viewTitle) : null;
    void guardSelection(request, () => perform(async () => {
      const saved = await reportingApi.saveReportPersonalView(reference, { id: previous?.id ?? "", title: viewTitle, report_version: asset.version, filters, panels: preferences, revision: previous?.revision ?? "0" });
      if (!alive.current) return;
      setViews((views) => [saved, ...views.filter((view) => view.id !== saved.id)]); update({ selectedView: saved.id }); setNotice(t("reports-view-saved"));
    }));
  };
  const selectView = (id: string) => {
    changeViewPeriod(null);
    const view = views.find((view) => view.id === id);
    if (!view) { resetFilters(); return; }
    const restored = restoreView(dashboard, view, timezone);
    update({ selectedView: id, viewTitle: view.title, draft: restored.filters, filters: restored.filters, panels: restored.panels, action: clearAction, purpose: normalPurpose });
    setNeedsReview(restored.changed); setNotice(restored.changed ? t("reports-selection-review") : "");
    setInvalidFilters({}); setPeriodValid(true); setFilterGeneration((value) => value + 1); setDrillHistory([]);
  };
  const preference = (panel: Panel) => preferences.find((item) => item.panel_id === panel.id) ?? { panel_id: panel.id, width: panel.width, height: panel.height, hidden: false };
  const updatePreference = (panel: Panel, change: Partial<PanelPreference>) => {
    const updated = { ...preference(panel), ...change };
    update({ panels: preferences.some((item) => item.panel_id === panel.id) ? preferences.map((item) => item.panel_id === panel.id ? updated : item) : [...preferences, updated] });
  };
  const ordered = [...dashboard.panels].sort((left, right) => {
    const rank = (panel: Panel) => { const index = preferences.findIndex((item) => item.panel_id === panel.id); return index < 0 ? preferences.length + dashboard.panels.indexOf(panel) : index; };
    return rank(left) - rank(right);
  });
  const resetLayout = () => {
    const count = changedPanelCount(dashboard.panels, ordered.map(preference));
    if (!count) return;
    const saved = views.find(view => view.id === selectedView);
    const recoverable = saved && JSON.stringify(saved.panels) === JSON.stringify(preferences);
    void restoreLayout(recoverable ? null : {
      title: t("reports-reset-layout"),
      description: t("reports-reset-layout-detail", { count, report: dashboard.title }),
      confirmLabel: t("reports-reset-layout"),
      destructive: true,
    }, () => update({ panels: [] }));
  };
  const move = (index: number, delta: number) => {
    const layout = ordered.map(preference);
    [layout[index], layout[index + delta]] = [layout[index + delta], layout[index]];
    update({ panels: layout });
  };
  const periodFields = new Set(periodKeys(dashboard.period));
  const ordinary = dashboard.filters.filter(({ parameter }) => !periodFields.has(parameter.key));
  const primary = ordinary.filter((filter) => filter.primary || filter.parameter.required);
  const secondary = ordinary.filter((filter) => !primary.includes(filter));
  const activeSecondary = secondary.filter(({ parameter }) => !!draft.find((binding) => binding.key === parameter.key)?.values.length).length;
  const renderFilter = ({ parameter }: DashboardFilter) => {
    const state = parameter.lookup ? choices[parameter.lookup.dataset_id] : undefined;
    let options = parameter.choices;
    let error = !lookupPending && state?.status === "error" ? translateError(state.error) : "";
    try { if (state?.status === "ready") options = lookupChoices(parameter, state.result); } catch (failure) { error = translateError(failure); }
    return <ReportFilterInput key={`${parameter.key}:${filterGeneration}`} parameter={parameter} values={draft.find((binding) => binding.key === parameter.key)?.values ?? []} choices={options}
      loading={!!parameter.lookup && (lookupPending || !state || state.status === "loading")} error={error} disabled={busy}
      onChange={(values) => update({ draft: mergeFilters(draft, [{ key: parameter.key, values }]) })}
      onValidityChange={(valid) => setInvalidFilters((current) => ({ ...current, [parameter.key]: !valid }))} />;
  };
  const dateLabel = (value: string) => formatTemporal(value);
  let periodLabel = "";
  if (periodSelection && "DateRange" in periodSelection) {
    const range = readRange(periodSelection.DateRange, filters);
    if (range) periodLabel = `${dateLabel(range.start)} – ${dateLabel(range.end)}`;
  } else if (periodSelection && "AsOfFilter" in periodSelection) {
    const value = bindingText(filters, periodSelection.AsOfFilter);
    if (value) periodLabel = t("reports-as-of-date", { date: dateLabel(value) });
  } else if (periodSelection && "AccountingPeriodFilter" in periodSelection) {
    const period = periods.find((period) => period.id === bindingText(filters, periodSelection.AccountingPeriodFilter));
    if (period) periodLabel = `${dateLabel(period.period_start)} – ${dateLabel(period.period_end)}`;
  }
  const currencies = [...new Set(asset.datasets.filter((dataset) => panelIds.includes(dataset.dataset_id)).flatMap((dataset) => dataset.definition.columns.map((column) => column.currency).filter(Boolean)))];
  const states = [...new Set(panelIds)].map((id) => results[id]);
  const completedAt = states.length && states.every((state) => state?.status === "ready") ? Math.max(...states.map((state) => state?.status === "ready" ? state.completedAt : 0)) : 0;
  const refreshButton = <RefreshButton type="submit" form={filterFormId}
    loading={refreshing || busy || periodLoading || (runnable && states.some((state) => !state || state.status === "loading"))}
    disabled={!periodError && (Object.values(invalidFilters).some(Boolean) || !periodValid || !selectionValid(dashboard, draft) || !knownPeriod(draft))}
    onRefresh={periodError ? onRefresh : apply} />;

  return <div className="space-y-5">
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {notice && <p role="status" className={uiText.help}>{notice}</p>}
    {drillHistory.length > 0 && <Button variant="outline" disabled={busy || pending} onClick={() => { const previous = drillHistory[drillHistory.length - 1]; setSelection(previous); setDrillHistory((history) => history.slice(0, -1)); }}><ArrowLeft />{t("reports-back-selection")}</Button>}
    {refreshContainer && createPortal(refreshButton, refreshContainer)}
    {canViewPeriod && <ReportViewPeriod value={viewPeriod} disabled={busy || refreshing} onChange={changeViewPeriod} />}
    <form id={filterFormId} className="space-y-5" onSubmit={(event) => { event.preventDefault(); apply(); }}>
    {(dashboard.period || dashboard.filters.length > 0 || pending) && <Card className="py-4"><CardContent className="space-y-4 px-4">
      <Toolbar>
        {dashboard.period && <ReportPeriodInput key={`period:${filterGeneration}`} period={dashboard.period} filters={draft} periods={periods} loading={periodLoading} error={periodError} disabled={busy}
          onChange={(bindings) => update({ draft: mergeFilters(draft, bindings) })} onValidityChange={setPeriodValid} />}
        {primary.map(renderFilter)}
        {secondary.length > 0 && <Button type="button" variant="outline" aria-expanded={moreFilters} aria-controls="report-more-filters" onClick={() => setMoreFilters(!moreFilters)}><SlidersHorizontal />{t("reports-more-filters", { count: activeSecondary })}</Button>}
        {dashboard.filters.length > 0 && <Button type="button" variant="ghost" disabled={busy} onClick={resetFilters}>{t("reports-reset-filters")}</Button>}
      </Toolbar>
      <Toolbar id="report-more-filters" className={moreFilters ? "border-t pt-4" : "hidden"}>{secondary.map(renderFilter)}</Toolbar>
      {pending && <p role="status" className="text-sm font-medium text-warning-text">{t("reports-unapplied")}</p>}
    </CardContent></Card>}
    <div className="space-y-2 text-sm" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-[min(100%,18rem)] flex-1 text-muted-foreground">{[t("reports-displayed-results"), periodLabel, dashboard.period?.date_basis, ...currencies, completedAt ? t("reports-updated-at", { time: new Intl.DateTimeFormat(language, { timeStyle: "short", timeZone: timezone || "UTC" }).format(completedAt) }) : runnable && states.some((state) => !state || state.status === "loading") ? t("reports-loading-data") : ""].filter(Boolean).join(" · ")}</p>
        {preview && refreshButton}
      </div>
      <div className="flex flex-wrap gap-2">{ordinary.map(({ parameter }) => {
        const values = filters.find((binding) => binding.key === parameter.key)?.values ?? [];
        if (!values.length) return null;
        let options = parameter.choices;
        const lookup = parameter.lookup ? choices[parameter.lookup.dataset_id] : undefined;
        try { if (lookup?.status === "ready") options = lookupChoices(parameter, lookup.result); } catch { /* Keep the applied value visible if choices cannot load. */ }
        const label = values.map((value) => options.find((choice) => JSON.stringify(choice.value) === JSON.stringify(value))?.label ?? scalarText(value)).join(", ");
        return <Badge key={parameter.key} variant="outline" className="max-w-full gap-2 whitespace-normal px-3 py-1"><span className="break-words">{parameter.label}: {label}</span>{!parameter.required && <Button type="button" variant="ghost" size="icon" className="size-5" disabled={busy} aria-label={t("reports-remove-filter-value", { filter: parameter.label })} onClick={() => update({ draft: mergeFilters(draft, [{ key: parameter.key, values: [] }]) })}><X /></Button>}</Badge>;
      })}</div>
    </div>
    </form>
    {!preview && <div className="space-y-3">
      <Toolbar>
        <Popover>
          <PopoverTrigger asChild><Button variant="outline">{t("reports-personal-views")}</Button></PopoverTrigger>
          <PopoverContent align="start" className="w-96 max-w-[calc(100vw-2rem)] space-y-3" aria-label={t("reports-personal-views")}>
        <ChoiceField label={t("reports-personal-views")} value={selectedView} onChange={([value]) => selectView(value)} disabled={busy}>
          <ChoiceOption value="">{t("reports-default-view")}</ChoiceOption>{views.map((view) => <ChoiceOption key={view.id} value={view.id}>{view.title}</ChoiceOption>)}
        </ChoiceField>
          <Input aria-label={t("reports-view-name")} placeholder={t("reports-view-name")} value={viewTitle} disabled={busy} onChange={(event) => update({ viewTitle: event.target.value })} />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy || pending || !viewTitle.trim() || !runnable || (!!selectedView && !savedView)} onClick={() => saveView()}>{t("reports-save-view")}</Button>
          {selectedView && <Button variant="outline" disabled={busy || pending || !viewTitle.trim() || !runnable} onClick={() => saveView(true)}>{t("reports-save-new-view")}</Button>}
          <Hint id="reports-selection-save-help" className="self-center" />
          {savedView && <Button variant="ghost" disabled={busy} onClick={() => void guardSelection(selectionConfirmation(t, asset.summary.title, savedView.title), () => perform(async () => {
            await reportingApi.deleteReportPersonalView(reference, savedView.id, savedView.revision);
            if (!alive.current) return;
            setViews((views) => views.filter((item) => item.id !== savedView.id)); update({ selectedView: "", viewTitle: "" });
          }))}>{t("reports-delete-view")}</Button>}
        </div>
        {pending && <p className="text-sm text-muted-foreground">{t("reports-apply-before-save")}</p>}
          </PopoverContent>
        </Popover>
        <Button variant="outline" onClick={() => setCustomizing(!customizing)} aria-expanded={customizing} aria-controls={layoutControlsId}><SlidersHorizontal />{t("reports-customize")}</Button>
      </Toolbar>
      {customizing && <div id={layoutControlsId} className="space-y-3 rounded-lg border p-4">
        <Button variant="ghost" size="sm" onClick={resetLayout}>{t("reports-reset-layout")}</Button>
        {ordered.map((panel, index) => { const settings = preference(panel); return <div key={panel.id} className="flex flex-wrap items-center gap-3">
          <ToggleField label={panel.title} value={!settings.hidden} onChange={(visible) => updatePreference(panel, { hidden: !visible })} />
          <ChoiceField className="w-40 max-w-full" value={String(settings.width)} label={t("reports-panel-width")} hideLabel onChange={([width]) => updatePreference(panel, { width: Number(width) })}>
            {![4, 6, 12].includes(settings.width) && <ChoiceOption value={settings.width}>{t("reports-layout-current")}</ChoiceOption>}
            <ChoiceOption value={4}>{t("reports-layout-small")}</ChoiceOption><ChoiceOption value={6}>{t("reports-layout-medium")}</ChoiceOption><ChoiceOption value={12}>{t("reports-layout-wide")}</ChoiceOption>
          </ChoiceField>
          <Button variant="ghost" size="sm" disabled={index === 0} onClick={() => move(index, -1)}>{t("reports-move-up")}</Button>
          <Button variant="ghost" size="sm" disabled={index === ordered.length - 1} onClick={() => move(index, 1)}>{t("reports-move-down")}</Button>
        </div>; })}
      </div>}
    </div>}
    {runnable && panelIds.length === 0 && <div className="rounded-lg border border-dashed p-8 text-center"><p className="mb-3 text-muted-foreground">{t("reports-panels-hidden")}</p><Button variant="outline" onClick={resetLayout}>{t("reports-reset-layout")}</Button></div>}
    {!runnable ? <Placeholder bordered>{t(accounting && periodLoading ? "reports-loading-data" : needsReview ? "reports-selection-review" : "reports-complete-filters")}</Placeholder> : <div className="flex flex-wrap gap-4">
      {ordered.map((panel) => {
        const settings = preference(panel);
        if (settings.hidden) return null;
        const dataset = asset.datasets.find((snapshot) => snapshot.dataset_id === panel.dataset_id)?.definition;
        const state = results[panel.dataset_id];
        return dataset ? <ReportPanelView key={panel.id} panel={{ ...panel, ...settings, description: [panel.description, viewPeriod && !dataset.view_date ? t("reports-panel-view-period-independent") : "", periodFields.size > 0 && ![...periodFields].every((key) => dashboard.filters.find((filter) => filter.parameter.key === key)?.targets.some((target) => target.dataset_id === panel.dataset_id)) ? t("reports-panel-period-independent") : ""].filter(Boolean).join(" ") }} dataset={dataset} selectionKey={JSON.stringify([filters, viewPeriod])}
            state={state?.status === "error" ? { status: "error", error: translateError(state.error) } : state ?? { status: "loading" }}
            actionsDisabled={busy || pending}
            onAction={(index, row) => act(panel, index, row)}
            onExport={() => exportPanel(panel)} />
            : <ErrorAlert key={panel.id}>{t("reports-dataset-missing")}</ErrorAlert>;
      })}
    </div>}
  </div>;
}
