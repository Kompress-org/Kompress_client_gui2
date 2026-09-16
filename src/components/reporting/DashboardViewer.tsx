import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, MoreHorizontal, SlidersHorizontal, X } from "lucide-react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { api } from "@/api/tauri";
import { useAuth, useWorkspace } from "@/stores/app";
import { useTranslation, translateError } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { AccountingPeriod } from "@/lib/accounting";
import { ReportPanelView } from "./ReportPanelView";
import { ReportFilterInput } from "./ReportFilterInput";
import { ReportPeriodInput } from "./ReportPeriodInput";
import { useReportResults } from "./useReportResults";
import { Capability, ExecutionPurpose, ReadMode, type Asset, type Cell, type DashboardFilter, type Panel, type PanelPreference, type ParameterBinding, type PersonalView } from "@/lib/reporting/contracts";
import { actionFilters, lookupChoices, mergeFilters, resultCsv, scalarText } from "@/lib/reporting/runtime";
import { bindingText, inheritedPeriod, periodKeys, readRange, resolvedFilters, restoreView, sameFilters, selectionValid, type ViewerSelection } from "@/lib/reporting/viewer";

type Props = { asset: Asset; refresh: number; preview?: boolean; initialFilters?: ParameterBinding[]; initialSelection?: ViewerSelection; onSelectionChange?: (selection: ViewerSelection) => void; onRefresh: () => void; onOpen: (asset: Asset, filters: ParameterBinding[]) => void };

export function DashboardViewer({ asset, refresh, preview = false, initialFilters = [], initialSelection, onSelectionChange, onRefresh, onOpen }: Props) {
  const { t, language } = useTranslation();
  const timezone = useAuth((state) => state.timezone);
  const navigate = useNavigate();
  const location = useLocation();
  const dashboard = "Dashboard" in asset.definition.content ? asset.definition.content.Dashboard : null;
  const [selection, setSelection] = useState<ViewerSelection>(() => {
    const restored = dashboard ? restoreView(dashboard, { filters: initialSelection?.filters ?? initialFilters, panels: initialSelection?.panels ?? [] }, timezone) : { filters: [], panels: [] };
    return { filters: restored.filters, draft: dashboard && initialSelection?.version === asset.version ? resolvedFilters(dashboard, initialSelection.draft, timezone) : restored.filters,
      panels: restored.panels, selectedView: initialSelection?.selectedView ?? "", viewTitle: initialSelection?.viewTitle ?? "",
      purpose: preview ? ExecutionPurpose.Preview : initialSelection?.version === asset.version ? initialSelection.purpose : ExecutionPurpose.View,
      action: initialSelection?.version === asset.version ? initialSelection.action : { panel_id: "", action_index: 0 }, version: asset.version };
  });
  const { filters, draft, panels: preferences, selectedView, viewTitle, purpose, action } = selection;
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
  const allowed = (capability: Capability) => preview || asset.summary.capabilities.includes(capability);
  const reference = { profile_name: asset.profile_name, asset_id: asset.summary.id };
  const panelIds = dashboard?.panels.filter((panel) => !preferences.find((item) => item.panel_id === panel.id)?.hidden).map((panel) => panel.dataset_id) ?? [];
  const lookupIds = dashboard?.filters.flatMap((filter) => filter.parameter.lookup ? [filter.parameter.lookup.dataset_id] : []) ?? [];
  const periodSelection = dashboard?.period?.selection;
  const accounting = !!periodSelection && "AccountingPeriodFilter" in periodSelection;
  const knownPeriod = (bindings: ParameterBinding[]) => !periodSelection || !("AccountingPeriodFilter" in periodSelection) || periods.some((period) => period.id === bindingText(bindings, periodSelection.AccountingPeriodFilter));
  const runnable = !!dashboard && selectionValid(dashboard, filters) && knownPeriod(filters) && !needsReview && selection.version === asset.version;
  const pending = !sameFilters(draft, filters) || Object.values(invalidFilters).some(Boolean) || !periodValid || needsReview;
  const results = useReportResults(asset, panelIds, filters, purpose, refresh, action, runnable);
  const choices = useReportResults(asset, lookupIds, lookupFilters, purpose, refresh, action);
  const lookupPending = !sameFilters(lookupFilters, draft);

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
    if (!preview) void api.getReportPersonalViews(reference).then((response) => { if (current) setViews(response.views); }).catch((error) => { if (current) setError(translateError(error)); });
    return () => { current = false; };
  }, [asset.profile_name, asset.summary.id, asset.version, preview]);
  useEffect(() => {
    if (!accounting) return;
    let current = true;
    setPeriodLoading(true); setPeriodError("");
    void api.listAccountingPeriods(asset.profile_name).then((response) => { if (current) setPeriods(response.periods); })
      .catch((error) => { if (current) setPeriodError(translateError(error)); }).finally(() => { if (current) setPeriodLoading(false); });
    return () => { current = false; };
  }, [accounting, asset.profile_name, refresh]);
  useEffect(() => {
    if (!dashboard?.refresh_seconds || preview || pending || needsReview) return;
    const timer = window.setInterval(() => { if (!document.hidden && !busy) onRefresh(); }, dashboard.refresh_seconds * 1000);
    return () => window.clearInterval(timer);
  }, [dashboard?.refresh_seconds, preview, busy, pending, needsReview, onRefresh]);

  if (!dashboard) return <Alert variant="destructive"><AlertDescription>{t("reports-not-dashboard")}</AlertDescription></Alert>;
  const normalPurpose = preview ? ExecutionPurpose.Preview : ExecutionPurpose.View;
  const clearAction = { panel_id: "", action_index: 0 };
  const apply = () => {
    if (Object.values(invalidFilters).some(Boolean) || !periodValid || !selectionValid(dashboard, draft) || !knownPeriod(draft)) return;
    if (!pending) { onRefresh(); return; }
    update({ filters: draft, purpose: normalPurpose, action: clearAction }); setNeedsReview(false); setDrillHistory([]); setError("");
  };
  const resetFilters = () => {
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
    const result = await api.executeReportDataset({ asset: reference, version: asset.version, dataset_id: panel.dataset_id, filters, purpose: ExecutionPurpose.Export, ...action });
    if (!alive.current) return;
    if (result.truncated) throw new Error(t("reports-export-incomplete"));
    const range = dashboard.period && "DateRange" in dashboard.period.selection ? readRange(dashboard.period.selection.DateRange, filters) : null;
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
      const destination = await api.getReportAsset({ profile_name: asset.profile_name, asset_id: target.Dashboard.dashboard_id }, ReadMode.Published);
      if (!alive.current) return;
      if (!("Dashboard" in destination.definition.content)) throw new Error(t("reports-not-dashboard"));
      const definition = destination.definition.content.Dashboard;
      const next = mergeFilters(destination.summary.capabilities.includes(Capability.Filter) ? inheritedPeriod(dashboard, definition, filters) : [], actionFilters(target.Dashboard.bindings, row, state.result.columns, definition));
      onSelectionChange?.(selection); onOpen(destination, next);
    }
  });
  const saveView = (create = false) => void perform(async () => {
    if (pending) return;
    const previous = create ? undefined : views.find((view) => view.id === selectedView);
    const saved = await api.saveReportPersonalView(reference, { id: previous?.id ?? "", title: viewTitle, report_version: asset.version, filters, panels: preferences, revision: previous?.revision ?? 0 });
    if (!alive.current) return;
    setViews((views) => [saved, ...views.filter((view) => view.id !== saved.id)]); update({ selectedView: saved.id }); setNotice(t("reports-view-saved"));
  });
  const selectView = (id: string) => {
    const view = views.find((view) => view.id === id);
    if (!view) { resetFilters(); return; }
    const restored = restoreView(dashboard, view, timezone);
    if (!allowed(Capability.Filter) && !sameFilters(restored.filters, resolvedFilters(dashboard, [], timezone))) {
      setError(t("reports-selection-not-allowed")); return;
    }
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
      loading={!!parameter.lookup && (lookupPending || !state || state.status === "loading")} error={error} disabled={!allowed(Capability.Filter) || busy}
      onChange={(values) => update({ draft: mergeFilters(draft, [{ key: parameter.key, values }]) })}
      onValidityChange={(valid) => setInvalidFilters((current) => ({ ...current, [parameter.key]: !valid }))} />;
  };
  const dateLabel = (value: string) => new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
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

  return <div className="space-y-5">
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
    {drillHistory.length > 0 && <Button variant="outline" disabled={busy || pending} onClick={() => { const previous = drillHistory[drillHistory.length - 1]; setSelection(previous); setDrillHistory((history) => history.slice(0, -1)); }}><ArrowLeft className="mr-2 size-4" />{t("reports-back-selection")}</Button>}
    <form className="space-y-4 rounded-xl border bg-card p-4" onSubmit={(event) => { event.preventDefault(); apply(); }}>
      <div className="flex flex-wrap items-end gap-4">
        {allowed(Capability.Filter) && dashboard.period && <ReportPeriodInput key={`period:${filterGeneration}`} period={dashboard.period} filters={draft} periods={periods} loading={periodLoading} error={periodError} disabled={busy}
          onChange={(bindings) => update({ draft: mergeFilters(draft, bindings) })} onValidityChange={setPeriodValid} />}
        {allowed(Capability.Filter) && primary.map(renderFilter)}
        {allowed(Capability.Filter) && secondary.length > 0 && <Button type="button" variant="outline" aria-expanded={moreFilters} aria-controls="report-more-filters" onClick={() => setMoreFilters(!moreFilters)}><SlidersHorizontal className="mr-2 size-4" />{t("reports-more-filters", { count: activeSecondary })}</Button>}
        <Button type="submit" disabled={busy || Object.values(invalidFilters).some(Boolean) || !periodValid || !selectionValid(dashboard, draft) || !knownPeriod(draft)}>{t("reports-update-results")}</Button>
        {allowed(Capability.Filter) && dashboard.filters.length > 0 && <Button type="button" variant="ghost" disabled={busy} onClick={resetFilters}>{t("reports-reset-filters")}</Button>}
      </div>
      {allowed(Capability.Filter) && <div id="report-more-filters" className={moreFilters ? "flex flex-wrap items-end gap-4 border-t pt-4" : "hidden"}>{secondary.map(renderFilter)}</div>}
      {pending && <p role="status" className="text-sm font-medium text-amber-700 dark:text-amber-400">{t("reports-unapplied")}</p>}
    </form>
    <div className="space-y-2 text-sm" aria-live="polite">
      <p className="text-muted-foreground">{[t("reports-displayed-results"), periodLabel, dashboard.period?.date_basis, ...currencies, completedAt ? t("reports-updated-at", { time: new Intl.DateTimeFormat(language, { timeStyle: "short", timeZone: timezone || "UTC" }).format(completedAt) }) : runnable && states.some((state) => !state || state.status === "loading") ? t("reports-loading-data") : ""].filter(Boolean).join(" · ")}</p>
      <div className="flex flex-wrap gap-2">{ordinary.map(({ parameter }) => {
        const values = filters.find((binding) => binding.key === parameter.key)?.values ?? [];
        if (!values.length) return null;
        let options = parameter.choices;
        const lookup = parameter.lookup ? choices[parameter.lookup.dataset_id] : undefined;
        try { if (lookup?.status === "ready") options = lookupChoices(parameter, lookup.result); } catch { /* Keep the applied value visible if choices cannot load. */ }
        const label = values.map((value) => options.find((choice) => JSON.stringify(choice.value) === JSON.stringify(value))?.label ?? scalarText(value)).join(", ");
        return <span key={parameter.key} className="inline-flex max-w-full items-center gap-2 rounded-full border px-3 py-1"><span className="break-words">{parameter.label}: {label}</span>{allowed(Capability.Filter) && !parameter.required && <button type="button" disabled={busy} aria-label={t("reports-remove-filter-value", { filter: parameter.label })} onClick={() => update({ draft: mergeFilters(draft, [{ key: parameter.key, values: [] }]) })}><X className="size-3.5" /></button>}</span>;
      })}</div>
    </div>
    {!preview && (views.length > 0 || allowed(Capability.Customize)) && <details className="rounded-lg border px-4 py-3"><summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium"><MoreHorizontal className="size-4" />{t("reports-more")}</summary>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <select className="rounded-md border bg-background px-3 py-2 text-sm" aria-label={t("reports-personal-views")} value={selectedView} onChange={(event) => selectView(event.target.value)} disabled={busy}>
          <option value="">{t("reports-default-view")}</option>{views.map((view) => <option key={view.id} value={view.id}>{view.title}</option>)}
        </select>
        {allowed(Capability.Customize) && <>
          <Input className="w-56" aria-label={t("reports-view-name")} placeholder={t("reports-view-name")} value={viewTitle} onChange={(event) => update({ viewTitle: event.target.value })} />
          <Button variant="outline" disabled={busy || pending || !viewTitle.trim() || !runnable} onClick={() => saveView()}>{t("reports-save-view")}</Button>
          {selectedView && <Button variant="outline" disabled={busy || pending || !viewTitle.trim() || !runnable} onClick={() => saveView(true)}>{t("reports-save-new-view")}</Button>}
          {selectedView && <Button variant="ghost" disabled={busy} onClick={() => void perform(async () => {
            const view = views.find((view) => view.id === selectedView);
            if (!view) return;
            await api.deleteReportPersonalView(reference, view.id, view.revision);
            if (!alive.current) return;
            setViews((views) => views.filter((item) => item.id !== view.id)); update({ selectedView: "", viewTitle: "" });
          })}>{t("reports-delete-view")}</Button>}
          <Button variant="outline" onClick={() => setCustomizing(!customizing)} aria-expanded={customizing}>{t("reports-customize")}</Button>
        </>}
      </div>
      {pending && <p className="mt-2 text-sm text-muted-foreground">{t("reports-apply-before-save")}</p>}
      {allowed(Capability.Customize) && <p className="mt-2 text-sm text-muted-foreground">{t("reports-selection-save-help")}</p>}
      {customizing && allowed(Capability.Customize) && <div className="mt-4 space-y-3 border-t pt-4">
        <Button variant="ghost" size="sm" onClick={() => update({ panels: [] })}>{t("reports-reset-layout")}</Button>
        {ordered.map((panel, index) => { const settings = preference(panel); return <div key={panel.id} className="flex flex-wrap items-center gap-3">
          <label className="flex min-w-48 items-center gap-2 text-sm"><input type="checkbox" checked={!settings.hidden} onChange={(event) => updatePreference(panel, { hidden: !event.target.checked })} />{panel.title}</label>
          <select className="rounded border bg-background p-1 text-sm" value={settings.width} aria-label={t("reports-panel-width")} onChange={(event) => updatePreference(panel, { width: Number(event.target.value) })}>
            {![4, 6, 12].includes(settings.width) && <option value={settings.width}>{t("reports-layout-current")}</option>}
            <option value={4}>{t("reports-layout-small")}</option><option value={6}>{t("reports-layout-medium")}</option><option value={12}>{t("reports-layout-wide")}</option>
          </select>
          <Button variant="ghost" size="sm" disabled={index === 0} onClick={() => move(index, -1)}>{t("reports-move-up")}</Button>
          <Button variant="ghost" size="sm" disabled={index === ordered.length - 1} onClick={() => move(index, 1)}>{t("reports-move-down")}</Button>
        </div>; })}
      </div>}
    </details>}
    {periodError && !allowed(Capability.Filter) && <Alert variant="destructive"><AlertDescription>{periodError}</AlertDescription></Alert>}
    {periodError && <Button variant="outline" onClick={onRefresh}>{t("reports-refresh")}</Button>}
    {runnable && panelIds.length === 0 && <div className="rounded-lg border border-dashed p-8 text-center"><p className="mb-3 text-muted-foreground">{t("reports-panels-hidden")}</p><Button variant="outline" onClick={() => update({ panels: [] })}>{t("reports-reset-layout")}</Button></div>}
    {!runnable ? <p className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">{t(accounting && periodLoading ? "reports-loading-data" : needsReview ? "reports-selection-review" : allowed(Capability.Filter) ? "reports-complete-filters" : "reports-selection-unavailable")}</p> : <div className="grid grid-cols-12 gap-4">
      {ordered.map((panel) => {
        const settings = preference(panel);
        if (settings.hidden) return null;
        const dataset = asset.datasets.find((snapshot) => snapshot.dataset_id === panel.dataset_id)?.definition;
        const state = results[panel.dataset_id];
        return <div key={panel.id} className="col-span-12 min-w-0 md:[grid-column:span_var(--report-span)]" style={{ "--report-span": settings.width } as CSSProperties}>
          {dataset ? <ReportPanelView panel={{ ...panel, ...settings, description: [panel.description, periodFields.size > 0 && ![...periodFields].every((key) => dashboard.filters.find((filter) => filter.parameter.key === key)?.targets.some((target) => target.dataset_id === panel.dataset_id)) ? t("reports-panel-period-independent") : ""].filter(Boolean).join(" ") }} dataset={dataset} selectionKey={JSON.stringify(filters)}
            state={state?.status === "ready" ? state : state?.status === "error" ? { status: "error", error: translateError(state.error) } : { status: "loading" }}
            onAction={allowed(Capability.Drill) && !busy && !pending ? (index, row) => act(panel, index, row) : undefined}
            onExport={!preview && allowed(Capability.Export) && !busy && !pending ? () => exportPanel(panel) : undefined} />
            : <Alert variant="destructive"><AlertDescription>{t("reports-dataset-missing")}</AlertDescription></Alert>}
        </div>;
      })}
    </div>}
  </div>;
}
