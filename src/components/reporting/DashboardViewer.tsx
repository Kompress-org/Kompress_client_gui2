import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { api } from "@/api/tauri";
import { useAuth, useWorkspace } from "@/stores/app";
import { useTranslation, translateError } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ReportPanelView } from "./ReportPanelView";
import { ReportFilterInput } from "./ReportFilterInput";
import { useReportResults } from "./useReportResults";
import { Capability, ExecutionPurpose, ReadMode, type Asset, type Cell, type Panel, type PanelPreference, type ParameterBinding, type PersonalView } from "@/lib/reporting/contracts";
import { actionFilters, defaultValues, lookupChoices, mergeFilters, resultCsv } from "@/lib/reporting/runtime";

type Props = { asset: Asset; refresh: number; preview?: boolean; initialFilters?: ParameterBinding[]; onRefresh: () => void; onOpen: (asset: Asset, filters: ParameterBinding[]) => void };

export function DashboardViewer({ asset, refresh, preview = false, initialFilters = [], onRefresh, onOpen }: Props) {
  const { t } = useTranslation();
  const timezone = useAuth((state) => state.timezone);
  const navigate = useNavigate();
  const [draft, setDraft] = useState(initialFilters);
  const [filters, setFilters] = useState(initialFilters);
  const [purpose, setPurpose] = useState<ExecutionPurpose>(preview ? ExecutionPurpose.Preview : ExecutionPurpose.View);
  const [action, setAction] = useState({ panel_id: "", action_index: 0 });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [views, setViews] = useState<PersonalView[]>([]);
  const [selectedView, setSelectedView] = useState("");
  const [viewTitle, setViewTitle] = useState("");
  const [preferences, setPreferences] = useState<PanelPreference[]>([]);
  const [customizing, setCustomizing] = useState(false);
  const [invalidFilters, setInvalidFilters] = useState<Record<string, boolean>>({});
  const [filterGeneration, setFilterGeneration] = useState(0);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const dashboard = "Dashboard" in asset.definition.content ? asset.definition.content.Dashboard : null;
  const allowed = (capability: Capability) => preview || asset.summary.capabilities.includes(capability);
  const reference = { profile_name: asset.profile_name, asset_id: asset.summary.id };
  const panelIds = dashboard?.panels.filter((panel) => !preferences.find((item) => item.panel_id === panel.id)?.hidden).map((panel) => panel.dataset_id) ?? [];
  const lookupIds = dashboard?.filters.flatMap((filter) => filter.parameter.lookup ? [filter.parameter.lookup.dataset_id] : []) ?? [];
  const results = useReportResults(asset, panelIds, filters, purpose, refresh, action);
  const choices = useReportResults(asset, lookupIds, draft, purpose, refresh, action);

  useEffect(() => {
    let current = true;
    if (!preview) void api.getReportPersonalViews(reference).then((response) => { if (current) setViews(response.views); }).catch((error) => { if (current) setError(translateError(error)); });
    return () => { current = false; };
  }, [asset.profile_name, asset.summary.id, asset.version, preview]);
  useEffect(() => {
    if (!dashboard?.refresh_seconds || preview) return;
    const timer = window.setInterval(() => { if (!document.hidden && !busy) onRefresh(); }, dashboard.refresh_seconds * 1000);
    return () => window.clearInterval(timer);
  }, [dashboard?.refresh_seconds, preview, busy, onRefresh]);

  if (!dashboard) return <Alert variant="destructive"><AlertDescription>{t("reports-not-dashboard")}</AlertDescription></Alert>;
  const filterValues = (key: string) => draft.find((binding) => binding.key === key)?.values;
  const apply = () => { if (Object.values(invalidFilters).some(Boolean)) return; setFilters(draft); setPurpose(preview ? ExecutionPurpose.Preview : ExecutionPurpose.View); setAction({ panel_id: "", action_index: 0 }); setError(""); };
  const reset = () => { setDraft([]); setFilters([]); setPreferences([]); setSelectedView(""); setViewTitle(""); setPurpose(preview ? ExecutionPurpose.Preview : ExecutionPurpose.View); setAction({ panel_id: "", action_index: 0 }); setInvalidFilters({}); setFilterGeneration((value) => value + 1); };
  const perform = async (operation: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try { await operation(); } catch (error) { setError(translateError(error)); } finally { setBusy(false); }
  };
  const exportPanel = (panel: Panel) => void perform(async () => {
    const result = await api.executeReportDataset({ asset: reference, version: asset.version, dataset_id: panel.dataset_id, filters, purpose: ExecutionPurpose.Export, ...action });
    if (!alive.current) return;
    if (result.truncated) throw new Error(t("reports-export-incomplete"));
    const path = await save({ defaultPath: `${panel.title.replace(/[^\p{L}\p{N} _-]/gu, "_")}.csv`, filters: [{ name: "CSV", extensions: ["csv"] }] });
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
      setDraft(next); setFilters(next); setAction({ panel_id: panel.id, action_index: index });
      setPurpose(preview ? ExecutionPurpose.Preview : ExecutionPurpose.Drill);
    } else if ("Record" in target) {
      const cell = row[state.result.columns.findIndex((column) => column.name === target.Record.id_field)];
      if (!cell || (cell.kind !== "integer" && cell.kind !== "unsigned") || !useWorkspace.getState().openExactRecord(asset.profile_name, target.Record.table_name, cell.value)) throw new Error(t("reports-invalid-record"));
      navigate("/record");
    } else {
      const destination = await api.getReportAsset({ profile_name: asset.profile_name, asset_id: target.Dashboard.dashboard_id }, ReadMode.Published);
      if (!alive.current) return;
      if (!("Dashboard" in destination.definition.content)) throw new Error(t("reports-not-dashboard"));
      const next = actionFilters(target.Dashboard.bindings, row, state.result.columns, destination.definition.content.Dashboard);
      onOpen(destination, next);
    }
  });
  const saveView = (create = false) => void perform(async () => {
    const previous = create ? undefined : views.find((view) => view.id === selectedView);
    const saved = await api.saveReportPersonalView(reference, { id: previous?.id ?? "", title: viewTitle, report_version: asset.version, filters, panels: preferences, revision: previous?.revision ?? 0 });
    setViews((views) => [saved, ...views.filter((view) => view.id !== saved.id)]); setSelectedView(saved.id); setNotice(t("reports-view-saved"));
  });
  const selectView = (id: string) => {
    const view = views.find((view) => view.id === id);
    if (!view) { reset(); return; }
    setSelectedView(id); setViewTitle(view.title); setDraft(view.filters); setFilters(view.filters); setPreferences(view.panels);
    setInvalidFilters({}); setFilterGeneration((value) => value + 1);
    setAction({ panel_id: "", action_index: 0 }); setPurpose(preview ? ExecutionPurpose.Preview : ExecutionPurpose.View);
  };
  const preference = (panel: Panel) => preferences.find((item) => item.panel_id === panel.id) ?? { panel_id: panel.id, width: panel.width, height: panel.height, hidden: false };
  const updatePreference = (panel: Panel, change: Partial<PanelPreference>) => setPreferences((current) => {
    const updated = { ...preference(panel), ...change };
    return current.some((item) => item.panel_id === panel.id) ? current.map((item) => item.panel_id === panel.id ? updated : item) : [...current, updated];
  });
  const ordered = [...dashboard.panels].sort((left, right) => {
    const rank = (panel: Panel) => { const index = preferences.findIndex((item) => item.panel_id === panel.id); return index < 0 ? preferences.length + dashboard.panels.indexOf(panel) : index; };
    return rank(left) - rank(right);
  });
  const move = (index: number, delta: number) => {
    const layout = ordered.map(preference);
    [layout[index], layout[index + delta]] = [layout[index + delta], layout[index]];
    setPreferences(layout);
  };

  return <div className="space-y-5">
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
    {dashboard.filters.length > 0 && <form className="flex flex-wrap items-end gap-4 rounded-xl border bg-card p-4" onSubmit={(event) => { event.preventDefault(); apply(); }}>
      {dashboard.filters.map(({ parameter }) => {
        const state = parameter.lookup ? choices[parameter.lookup.dataset_id] : undefined;
        let options = parameter.choices;
        let error = state?.status === "error" ? translateError(state.error) : "";
        try { if (state?.status === "ready") options = lookupChoices(parameter, state.result); } catch (failure) { error = translateError(failure); }
        return <ReportFilterInput key={`${parameter.key}:${filterGeneration}`} parameter={parameter} values={filterValues(parameter.key) ?? defaultValues(parameter, timezone)} choices={options}
          loading={!!parameter.lookup && (!state || state.status === "loading")} error={error} disabled={!allowed(Capability.Filter) || busy}
          onChange={(values) => setDraft((current) => mergeFilters(current, [{ key: parameter.key, values }]))}
          onValidityChange={(valid) => setInvalidFilters((current) => ({ ...current, [parameter.key]: !valid }))} />;
      })}
      {allowed(Capability.Filter) && <Button type="submit" disabled={busy || Object.values(invalidFilters).some(Boolean)}>{t("reports-apply-filters")}</Button>}
      <Button type="button" variant="ghost" disabled={busy} onClick={reset}>{t("reports-reset")}</Button>
    </form>}
    {!preview && <div className="flex flex-wrap items-center gap-2">
      <select className="rounded-md border bg-background px-3 py-2 text-sm" aria-label={t("reports-personal-views")} value={selectedView} onChange={(event) => selectView(event.target.value)} disabled={busy}>
        <option value="">{t("reports-default-view")}</option>
        {views.map((view) => <option key={view.id} value={view.id} disabled={view.report_version !== asset.version}>{view.title}{view.report_version !== asset.version ? ` (${t("reports-older-version")})` : ""}</option>)}
      </select>
      {allowed(Capability.Customize) && <>
        <Button variant="outline" onClick={() => setCustomizing(!customizing)}>{t("reports-customize")}</Button>
        <Input className="w-56" aria-label={t("reports-view-name")} placeholder={t("reports-view-name")} value={viewTitle} onChange={(event) => setViewTitle(event.target.value)} />
        <Button variant="outline" disabled={busy || !viewTitle.trim()} onClick={() => saveView()}>{t("reports-save-view")}</Button>
        {selectedView && <Button variant="outline" disabled={busy || !viewTitle.trim()} onClick={() => saveView(true)}>{t("reports-save-new-view")}</Button>}
        {selectedView && <Button variant="ghost" disabled={busy} onClick={() => void perform(async () => {
          const view = views.find((view) => view.id === selectedView);
          if (!view) return;
          await api.deleteReportPersonalView(reference, view.id, view.revision);
          setViews((views) => views.filter((item) => item.id !== view.id)); reset();
        })}>{t("reports-delete-view")}</Button>}
      </>}
    </div>}
    {customizing && allowed(Capability.Customize) && <div className="space-y-2 rounded-xl border p-4">
      {ordered.map((panel, index) => { const settings = preference(panel); return <div key={panel.id} className="flex flex-wrap items-center gap-3">
        <label className="flex min-w-48 items-center gap-2 text-sm"><input type="checkbox" checked={!settings.hidden} onChange={(event) => updatePreference(panel, { hidden: !event.target.checked })} />{panel.title}</label>
        <select className="rounded border bg-background p-1 text-sm" value={settings.width} aria-label={t("reports-panel-width")} onChange={(event) => updatePreference(panel, { width: Number(event.target.value) })}>{[3, 4, 6, 8, 12, settings.width].filter((width, index, values) => values.indexOf(width) === index).sort((a, b) => a - b).map((width) => <option key={width} value={width}>{width}/12</option>)}</select>
        <Input className="w-24" type="number" min={160} max={1200} step={40} value={settings.height} aria-label={t("reports-panel-height")} onChange={(event) => { const height = Number(event.target.value); if (Number.isInteger(height) && height >= 160 && height <= 1200) updatePreference(panel, { height }); }} />
        <Button variant="ghost" size="sm" disabled={index === 0} onClick={() => move(index, -1)}>{t("reports-move-up")}</Button>
        <Button variant="ghost" size="sm" disabled={index === ordered.length - 1} onClick={() => move(index, 1)}>{t("reports-move-down")}</Button>
      </div>; })}
    </div>}
    <div className="grid grid-cols-12 gap-4">
      {ordered.map((panel) => {
        const settings = preference(panel);
        if (settings.hidden) return null;
        const dataset = asset.datasets.find((snapshot) => snapshot.dataset_id === panel.dataset_id)?.definition;
        const state = results[panel.dataset_id];
        return <div key={panel.id} className="col-span-12 min-w-0 md:[grid-column:span_var(--report-span)]" style={{ "--report-span": settings.width } as CSSProperties}>
          {dataset ? <ReportPanelView panel={{ ...panel, ...settings }} dataset={dataset}
            state={state?.status === "ready" ? state : state?.status === "error" ? { status: "error", error: translateError(state.error) } : { status: "loading" }}
            onAction={allowed(Capability.Drill) && !busy ? (index, row) => act(panel, index, row) : undefined}
            onExport={!preview && allowed(Capability.Export) && !busy ? () => exportPanel(panel) : undefined} />
            : <Alert variant="destructive"><AlertDescription>{t("reports-dataset-missing")}</AlertDescription></Alert>}
        </div>;
      })}
    </div>
  </div>;
}
