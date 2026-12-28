import { formatTemporal } from "@/shared/temporal/temporal";
import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { reportingApi } from "@/reporting/api";
import { archiveConfirmation, publishConfirmation, restoreConfirmation } from "@/reporting/lib/reportConfirmation";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { useTranslation, translateError } from "@/i18n";
import { confirmDiscardUnsavedChanges, confirmUnsavedChanges, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { TabsContent } from "@/shared/ui/tabs";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Card, CardContent } from "@/shared/ui/card";
import { Button } from "@/shared/ui/button";
import { Hint } from "@/shared/ui/hint";
import { Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { AssetKind, ExecutionPurpose, ReadMode, type Asset, type AssetSummary, type Definition, type VersionSummary, type DatasetDefinition, type QueryResult, type ParameterBinding, type ViewPeriod } from "@/reporting/lib/contracts";
import { newDataset, newPanel, nextKey } from "@/reporting/lib/designer";
import { hasQuerySetup } from "@/reporting/lib/draftChanges";
import { useReportRemoval } from "./useReportRemoval";
import { completeDefinition, definitionText, EditorTab, newReport, parseDefinition, parsePanels, querySnapshots, queryUsed, renameQuery, temporaryAsset, SourceSection } from "@/reporting/lib/authoring";
import { resultCsv } from "@/reporting/lib/runtime";
import { datasetViewPeriod } from "@/reporting/lib/viewPeriod";
import { inferColumns, restylePreview, queryKey as dataKey } from "@/reporting/lib/queryColumns";
import { SectionSwitcher } from "@/shared/layout/SectionSwitcher";
import { ReportPanelView } from "./ReportPanelView";
import { DatasetEditor } from "./DatasetEditor";
import { DashboardEditor } from "./DashboardEditor";
import { DatasetPreview } from "./DatasetPreview";
import { DashboardViewer } from "./DashboardViewer";
import { ChoiceField, ChoiceOption, EditorSection, TextField } from "./EditorFields";
import { uiText } from "@/shared/utils/uiText";

type SourceDraft = { section: SourceSection; text: string; initialText: string; error: string };
export function ReportDesigner({ profile, initialAssetId = "", initialDefinition, canPublish = false, onPublished, onCancel }: { profile: string; initialAssetId?: string; initialDefinition?: Definition; canPublish?: boolean; onPublished?: (id: string) => void; onCancel: () => void }) {
  const { t } = useTranslation();
  const [assets, setAssets] = useState<AssetSummary[]>([]);
  const [asset, setAsset] = useState<Asset | null>(() => initialAssetId ? null : temporaryAsset(profile, initialDefinition ?? newReport(t("reports-new-report"))));
  const [definition, setDefinition] = useState<Definition | null>(() => initialAssetId ? null : structuredClone(initialDefinition ?? newReport(t("reports-new-report"))));
  const [unsavedCopy, setUnsavedCopy] = useState(!!initialDefinition);
  const [tab, setTab] = useState<EditorTab>(EditorTab.Sql);
  const [queryKey, setQueryKey] = useState("");
  const [queryName, setQueryName] = useState("");
  const [source, setSource] = useState<SourceDraft | null>(null);
  const [versions, setVersions] = useState<VersionSummary[]>([]);
  const [history, setHistory] = useState(false);
  const [preview, setPreview] = useState<Asset | null>(null);
  const [previewRefresh, setPreviewRefresh] = useState(0);
  const previewFilters = useRef<ParameterBinding[]>([]);
  const previewPeriod = useRef<ViewPeriod | null>(null);
  const rememberPreviewPeriod = useCallback((period: ViewPeriod | null) => { previewPeriod.current = period; }, []);
  const rememberPreviewFilters = useCallback((filters: ParameterBinding[]) => { previewFilters.current = filters; }, []);
  const rememberPreviewSelection = useCallback((selection: { filters: ParameterBinding[] }) => { previewFilters.current = selection.filters; }, []);
  const [publishedFingerprint, setPublishedFingerprint] = useState<string | null>(null);
  const selectionEpoch = useRef(0);
  const [data, setData] = useState<Record<string, { key: string; result: QueryResult }>>({});
  const [queryErrors, setQueryErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const alive = useRef(true);
  const working = useRef(false);
  const fingerprint = JSON.stringify(definition);
  const sourceDirty = source !== null && source.text !== source.initialText;
  const dirty = sourceDirty || unsavedCopy || !!definition && fingerprint !== JSON.stringify(asset?.definition);
  const canSave = !asset?.summary.id || asset.summary.can_edit;
  const dashboard = definition && "Dashboard" in definition.content ? definition.content.Dashboard : null;
  const query = dashboard?.queries.find((q) => q.key === queryKey) ?? dashboard?.queries[0];
  const editorTabs = dashboard ? [EditorTab.Sql, EditorTab.Charts, EditorTab.Controls, EditorTab.Save] : [EditorTab.Sql, EditorTab.Save];
  const selectedDataset = query?.definition ?? (definition && "Dataset" in definition.content ? definition.content.Dataset : null);
  const reference = { profile_name: profile, asset_id: asset?.summary.id ?? "" };
  const archived = asset?.summary.archived ?? false;
  const guardReport = useGuardedAction(profile, asset, definition, source, versions, dirty, busy, canPublish);
  const change = (next: Definition) => { setDefinition(next); setPreview((current) => current ? restylePreview(current, next) : null); setNotice(""); setError(""); };
  const remove = useReportRemoval(definition, profile, busy || archived);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { setQueryName(query?.key ?? ""); }, [query?.key]);
  useEffect(() => registerUnsavedDiscardHandler(() => {
    if (asset) setDefinition(structuredClone(asset.definition));
    setUnsavedCopy(false); setSource(null); setPreview(null);
  }), [asset]);
  const reload = useCallback(async () => {
    const response = await reportingApi.listReportAssets(profile, true);
    if (alive.current) setAssets(response.assets);
  }, [profile]);
  useEffect(() => {
    let current = true;
    void reportingApi.listReportAssets(profile, true).then((response) => {
      if (current) { setAssets(response.assets); setError(""); }
    }).catch((error) => { if (current) setError(translateError(error)); });
    return () => { current = false; };
  }, [profile]);
  const perform = async (operation: () => Promise<void>) => {
    if (working.current) return;
    working.current = true; setBusy(true); setError(""); setNotice("");
    try { await operation(); } catch (error) { if (alive.current) setError(translateError(error)); }
    finally { working.current = false; if (alive.current) setBusy(false); }
  };
  const adopt = (next: Asset, unsaved = false) => {
    setUnsavedCopy(unsaved);
    const complete = completeDefinition(next.definition, next.datasets, false);
    next = { ...next, definition: complete };
    const epoch = ++selectionEpoch.current;
    setPublishedFingerprint(next.version > 0 ? JSON.stringify(next.definition) : null);
    if (next.version === 0 && next.summary.published_version > 0) void reportingApi.getReportAsset({ profile_name: profile, asset_id: next.summary.id }, ReadMode.Published).then((published) => {
      if (alive.current && selectionEpoch.current === epoch) setPublishedFingerprint(JSON.stringify(published.definition));
    }).catch(() => {});
    previewFilters.current = []; previewPeriod.current = null;
    setAsset(next); setDefinition(complete); setSource(null); setPreview(null); setHistory(false); setVersions([]); setQueryKey(""); setTab(EditorTab.Sql); setData({}); setQueryErrors({});
  };
  const cancel = () => void perform(async () => {
    if (await confirmDiscardUnsavedChanges(dirty) && alive.current) onCancel();
  });
  const saveCurrent = async (): Promise<Asset | null> => {
    if (!asset || !definition || source || !canSave) return null;
    const next = dirty || !asset.summary.id ? await reportingApi.saveReportDraft(reference, asset.summary.draft_revision, definition) : asset;
    if (!alive.current) return null;
    setUnsavedCopy(false); setAsset(next); setDefinition(structuredClone(next.definition));
    if (dirty) setPreview(null);
    await reload();
    return alive.current ? next : null;
  };
  const previewCurrent = (): Asset | null => definition && !source ? temporaryAsset(profile, definition) : null;
  const select = (id: string) => void perform(async () => {
    if (!await confirmDiscardUnsavedChanges(dirty)) return;
    const next = await reportingApi.getReportAsset({ profile_name: profile, asset_id: id }, assets.find((asset) => asset.id === id)?.can_edit === false ? ReadMode.Published : ReadMode.Draft);
    if (alive.current) adopt(next);
  });
  useEffect(() => {
    if (initialAssetId) void perform(async () => {
      const listing = await reportingApi.listReportAssets(profile, true);
      const mode = listing.assets.find((asset) => asset.id === initialAssetId)?.can_edit ? ReadMode.Draft : ReadMode.Published;
      const next = await reportingApi.getReportAsset({ profile_name: profile, asset_id: initialAssetId }, mode);
      if (alive.current) adopt(next);
    });
  }, [initialAssetId]);
  const updateDataset = (dataset: DatasetDefinition) => {
    if (!definition) return;
    setQueryErrors((errors) => ({ ...errors, [query?.key ?? asset?.summary.id ?? ""]: "" }));
    change(dashboard && query
      ? { ...definition, content: { Dashboard: { ...dashboard, queries: dashboard.queries.map((q) => q.key === query.key ? { ...q, definition: dataset } : q) } } }
      : { schema_version: 1, content: { Dataset: dataset } });
  };
  const runDataset = (dataset: DatasetDefinition) => void perform(async () => {
    const key = query?.key ?? asset?.summary.id ?? "";
    setQueryErrors((errors) => ({ ...errors, [key]: "" }));
    const clearPreview = () => setData((current) => { const next = { ...current }; delete next[key]; return next; });
    if (data[key]?.key !== dataKey(dataset) || dataset.parameters.length) clearPreview();
    if (dataset.parameters.length) {
      const result = previewCurrent();
      if (result) { setPreview(result); setPreviewRefresh((value) => value + 1); }
      return;
    }
    try {
      const result = await reportingApi.executeReportDataset({ asset: { profile_name: profile, asset_id: "" }, version: 0, dataset_id: "", filters: [],
        purpose: ExecutionPurpose.Preview, panel_id: "", action_index: 0, definition: { schema_version: 1, content: { Dataset: { ...dataset, columns: [] } } } });
      if (!alive.current) return;
      const columns = inferColumns(result.columns, dataset.columns);
      updateDataset({ ...dataset, columns });
      setData((current) => ({ ...current, [key]: { key: dataKey(dataset), result } }));
    } catch (error) {
      if (!alive.current) return;
      clearPreview();
      setQueryErrors((errors) => ({ ...errors, [key]: translateError(error) }));
    }
  });
  const exportDefinition = () => void perform(async () => {
    if (!definition) return;
    const path = await save({ defaultPath: `${asset?.summary.id || "report"}.json`, filters: [{ name: "JSON", extensions: ["json"] }] });
    if (path && alive.current) await writeTextFile(path, source?.section === SourceSection.Report ? source.text : definitionText(completeDefinition(definition, asset?.datasets ?? [])));
  });
  const applySource = () => {
    if (!source || !definition) return;
    try {
      if (new TextEncoder().encode(source.text).length > 1024 * 1024) throw new Error(t("reports-import-too-large"));
      const next = source.section === SourceSection.Report ? parseDefinition(source.text) : dashboard
        ? { schema_version: 1 as const, content: { Dashboard: { ...dashboard, panels: parsePanels(JSON.parse(source.text)) } } } : definition;
      if (("Dashboard" in next.content) !== ("Dashboard" in definition.content)) throw new Error(t("reports-kind-unchanged"));
      change(next); setSource(null);
    } catch (error) { setSource({ ...source, error: translateError(error) }); }
  };
  const beginSource = (section: SourceSection) => {
    if (!definition) return;
    const text = definitionText(section === SourceSection.Charts ? dashboard?.panels : definition);
    setSource({ section, text, initialText: text, error: "" });
  };
  return <div className="space-y-5" data-report-designer="true" data-dirty={dirty ? "true" : undefined}>
    <div className="flex flex-wrap items-end gap-2">
      <ChoiceField className="w-full sm:max-w-md" label={t("reports-edit-asset")} value={asset?.summary.id ?? ""} disabled={busy} onChange={([value]) => { if (value) select(value); }}>
        <ChoiceOption value="">{t("reports-edit-asset")}</ChoiceOption>{assets.map((asset) => <ChoiceOption key={asset.id} value={asset.id}>{asset.title || t("reports-new-report")}{asset.kind === AssetKind.Dataset ? ` · ${t("reports-dataset")}` : ""}{asset.archived ? ` (${t("reports-archived")})` : ""}</ChoiceOption>)}
      </ChoiceField>
      <Button disabled={busy} onClick={() => void perform(async () => {
        if (!await confirmDiscardUnsavedChanges(dirty)) return;
        adopt(temporaryAsset(profile, newReport(t("reports-new-report"))));
      })}>{t("reports-new-report")}</Button>
      {definition && <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline">{t("reports-definition-menu")}</Button></DropdownMenuTrigger><DropdownMenuContent align="end" className="min-w-56">
        {definition && <>
          <DropdownMenuItem disabled={busy || source?.section === SourceSection.Charts} onSelect={exportDefinition}>{t("reports-export-definition")}</DropdownMenuItem>
          <DropdownMenuItem disabled={busy || archived || source !== null} onSelect={() => beginSource(SourceSection.Report)}>{t("reports-edit-definition")}</DropdownMenuItem>
          {dashboard && <DropdownMenuItem disabled={busy || archived || source !== null} onSelect={() => beginSource(SourceSection.Charts)}>{t("reports-edit-charts")}</DropdownMenuItem>}
          <DropdownMenuItem disabled={busy || source !== null} onSelect={() => void perform(async () => {
            const copy = structuredClone(definition); const content = "Dashboard" in copy.content ? copy.content.Dashboard : copy.content.Dataset;
            content.title = t("reports-copy-name", { name: content.title });
            if (!await confirmDiscardUnsavedChanges(dirty)) return;
            adopt(temporaryAsset(profile, copy), true);
          })}>{t("reports-duplicate")}</DropdownMenuItem>
          <DropdownMenuItem disabled={busy || !asset?.summary.id || !canSave} onSelect={() => void perform(async () => { const result = await reportingApi.listReportVersions(reference); if (alive.current) { setVersions(result.versions); setHistory(!history); } })}>{t("reports-history")}</DropdownMenuItem>
          <DropdownMenuItem disabled={busy || !asset?.summary.id} onSelect={() => select(asset!.summary.id)}>{t("reports-reload-draft")}</DropdownMenuItem>
          <DropdownMenuItem disabled={busy || dirty || !asset?.summary.id || !canSave} onSelect={() => asset && void guardReport(archiveConfirmation(t, asset.summary), () => perform(async () => {
            const next = await reportingApi.setReportArchived(reference, asset.summary.draft_revision, !archived);
            if (alive.current) { adopt(next); await reload(); }
          }))}>{t(archived ? "reports-unarchive" : "reports-archive")}</DropdownMenuItem>
        </>}
      </DropdownMenuContent></DropdownMenu>}
      <Button variant="outline" disabled={busy} onClick={cancel}><X aria-hidden="true" />{t(dirty ? "common-discard" : "common-cancel")}</Button>
    </div>
    {!definition && <p className="rounded-lg border border-dashed p-8 text-sm text-muted-foreground max-sm:p-4">{t("reports-author-empty")}</p>}
    {asset && definition && <>
      {history && <section className="space-y-2 rounded-lg border p-4"><h3 className="font-medium">{t("reports-history")}</h3>{versions.length === 0 && <p className="text-sm">{t("reports-no-versions")}</p>}{versions.map((version) => <div key={version.version} className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <span>{version.version} · {version.title} · {version.created_by} · {formatTemporal(version.created_at)}</span>
        <Button variant="outline" size="sm" disabled={busy || archived || !canSave} onClick={() => void guardReport(restoreConfirmation(t, asset.summary, version.version, dirty), () => perform(async () => {
          const restored = await reportingApi.restoreReportDraft(reference, asset.summary.draft_revision, version.version);
          if (alive.current) { adopt(restored); setNotice(t("reports-restored")); await reload(); }
        }))}>{t("reports-restore-draft")}</Button>
      </div>)}</section>}
      {source && <Dialog open onOpenChange={async (open) => {
        if (!open) {
          if (busy || !await confirmUnsavedChanges(sourceDirty)) return;
          setSource(null);
        }
      }}>
        <DialogContent className="overflow-y-auto sm:max-w-4xl">
        <DialogHeader><DialogTitle className="flex items-center gap-1.5">{t(source.section === SourceSection.Report ? "reports-edit-definition" : "reports-edit-charts")}<Hint id="reports-source-help" /></DialogTitle></DialogHeader>
        <Textarea disabled={busy} aria-label={t("reports-edit-definition")} aria-invalid={!!source.error} aria-describedby={source.error ? "report-source-error" : undefined} className="min-h-[28rem] font-mono text-sm max-sm:min-h-[16rem]" spellCheck={false} value={source.text} onChange={(event) => setSource({ ...source, text: event.target.value, error: "" })} />
        {source.error && <p id="report-source-error" role="alert" className="text-sm text-destructive-text">{source.error}</p>}
        <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={applySource}>{t("reports-apply-definition")}</Button><Button variant="outline" disabled={busy} onClick={async () => { if (await confirmUnsavedChanges(sourceDirty)) setSource(null); }}>{t("reports-discard-source")}</Button></div>
        </DialogContent>
      </Dialog>}
        <SectionSwitcher
          value={tab}
          onSwitch={setTab}
          label={t("reports-report-settings")}
          className="min-w-0 gap-4"
          sections={editorTabs.map((value) => ({
            value,
            label: t(`reports-step-${value}`),
            disabled: busy,
          }))}
        >
        <div className="layout-panels grid items-start gap-6">
        <div className="min-w-0 space-y-4">
        <TabsContent key={tab} value={tab}><Card className="py-4"><CardContent className="px-4"><fieldset disabled={busy || archived} className="min-w-0 space-y-4 disabled:opacity-70">
          <div className="space-y-1"><h2 className="flex items-center gap-1.5 font-semibold">
            {t(`reports-step-${tab}`)}
            <Hint id={tab === EditorTab.Sql ? "reports-editor-sql-help" : tab === EditorTab.Charts ? "reports-editor-charts-help" : tab === EditorTab.Controls ? "reports-editor-controls-help" : "reports-editor-save-help"} />
          </h2></div>
          {tab === EditorTab.Sql && <>
            {selectedDataset && <DatasetEditor key={query?.key ?? asset.summary.id} profile={profile} dataset={selectedDataset} onChange={updateDataset} onRun={runDataset} running={busy} error={queryErrors[query?.key ?? asset.summary.id]} showViewPeriodSettings={!dashboard} />}
            {dashboard && <EditorSection className="space-y-3" title={<>{t("reports-advanced-queries")}</>}>
              <div className="flex flex-wrap gap-2">
                <ChoiceField className="w-full" label={t("reports-query")} hideLabel value={query?.key ?? ""} onChange={([value]) => setQueryKey(value)}>{dashboard.queries.map((q) => <ChoiceOption key={q.key} value={q.key}>{q.key} · {q.definition.title}</ChoiceOption>)}</ChoiceField>
                <Button variant="outline" disabled={dashboard.queries.length >= 64} onClick={() => {
                  const key = nextKey("query", dashboard.queries.map((q) => q.key)); const next = newDataset(key);
                  if ("Dataset" in next.content) { change({ ...definition, content: { Dashboard: { ...dashboard, queries: [...dashboard.queries, { key, definition: next.content.Dataset }] } } }); setQueryKey(key); }
                }}>{t("reports-add-query")}</Button>
                {query && <Button variant="ghost" disabled={queryUsed(dashboard, query.key)} title={t("reports-remove-query-help")} onClick={() => {
                  if (queryUsed(dashboard, query.key)) return;
                  remove(hasQuerySetup(query) || queryName !== query.key, t("reports-remove-query"), query.definition.title || query.key,
                    () => change({ ...definition, content: { Dashboard: { ...dashboard, queries: dashboard.queries.filter((q) => q.key !== query.key) } } }));
                }}>{t("reports-remove-query")}</Button>}
              </div>
              {query && <div className="space-y-2"><label className="space-y-1 text-sm">{t("reports-query-key")}<Input value={queryName} onChange={(event) => setQueryName(event.target.value)} /></label><Button variant="outline" disabled={queryName === query.key} onClick={() => { try { change({ ...definition, content: { Dashboard: renameQuery(dashboard, query.key, queryName) } }); setQueryKey(queryName); } catch (error) { setError(translateError(error)); } }}>{t("reports-rename-query")}</Button></div>}
            </EditorSection>}

          </>}
          {dashboard && tab === EditorTab.Charts && <DashboardEditor section={EditorTab.Charts} profile={profile} dashboard={dashboard} datasets={querySnapshots(dashboard.queries)} dashboards={assets.filter((a) => a.kind === AssetKind.Dashboard && a.published_version > 0 && !a.archived)} onChange={(Dashboard) => change({ schema_version: 1, content: { Dashboard } })} />}
          {dashboard && tab === EditorTab.Controls && <DashboardEditor section={EditorTab.Controls} profile={profile} dashboard={dashboard} datasets={querySnapshots(dashboard.queries)} dashboards={assets.filter((a) => a.kind === AssetKind.Dashboard && a.published_version > 0 && !a.archived)} onChange={(Dashboard) => change({ schema_version: 1, content: { Dashboard } })} />}
          {tab === EditorTab.Save && <>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-1.5 font-semibold">{t("reports-report-settings")}<Hint id="reports-draft-help" /></h2><span className={uiText.help} role="status">{t(archived ? "reports-archived" : !asset.summary.id ? "reports-temporary" : asset.summary.published_version === 0 ? "reports-status-unpublished" : "reports-status-published", { version: asset.summary.published_version })}{publishedFingerprint !== null && fingerprint !== publishedFingerprint ? ` · ${t("reports-status-changes")}` : ""}{dirty ? ` · ${t("reports-unsaved")}` : ""}</span></div>
        <fieldset disabled={busy || archived || source !== null} className="space-y-3">
          <TextField label={t("reports-name")} value={dashboard?.title ?? ("Dataset" in definition.content ? definition.content.Dataset.title : "")} onChange={(title) => change(dashboard ? { ...definition, content: { Dashboard: { ...dashboard, title, panels: dashboard.panels.map((panel) => panel.title === dashboard.title ? { ...panel, title } : panel) } } } : "Dataset" in definition.content ? { ...definition, content: { Dataset: { ...definition.content.Dataset, title } } } : definition)} />
          <TextField label={t("reports-description")} value={dashboard?.description ?? ("Dataset" in definition.content ? definition.content.Dataset.description : "")} onChange={(description) => change(dashboard ? { ...definition, content: { Dashboard: { ...dashboard, description } } } : "Dataset" in definition.content ? { ...definition, content: { Dataset: { ...definition.content.Dataset, description } } } : definition)} />
        </fieldset>
      </div>

          </>}
        </fieldset></CardContent></Card></TabsContent>
        {tab !== EditorTab.Save && <Button className="w-full" variant="outline" disabled={busy} onClick={() => setTab(editorTabs[editorTabs.indexOf(tab) + 1] ?? EditorTab.Save)}>{t("reports-next-step", { step: t(`reports-step-${editorTabs[editorTabs.indexOf(tab) + 1] ?? EditorTab.Save}`) })}</Button>}
        </div>
        <section className="min-w-0 space-y-4 xl:sticky xl:top-4" aria-label={t("reports-preview")}>
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="flex items-center gap-1.5 font-semibold">{t("reports-preview")}<Hint id={["reports-live-preview-help", !!preview && "reports-preview-help"]} /></h2></div>
            <Button variant="outline" disabled={busy || archived} onClick={() => void perform(async () => { const result = previewCurrent(); if (result) { setPreview(result); setPreviewRefresh((value) => value + 1); } })}>{t("reports-preview-filters")}</Button>
          </div>
          {preview ? <>
            {"Dataset" in preview.definition.content ? <DatasetPreview key={`${preview.summary.id}:${preview.summary.draft_revision}:${previewRefresh}`} asset={preview} onFiltersChange={rememberPreviewFilters} onViewPeriodChange={rememberPreviewPeriod} />
              : <DashboardViewer key={`${preview.summary.id}:${preview.summary.draft_revision}`} asset={preview} refresh={previewRefresh} preview onSelectionChange={rememberPreviewSelection} onViewPeriodChange={rememberPreviewPeriod} onRefresh={() => setPreviewRefresh((value) => value + 1)} onOpen={() => setNotice(t("reports-preview-navigation"))} />}
          </> : (tab === EditorTab.Sql || !dashboard
            ? [{ ...newPanel(query?.key ?? asset.summary.id, dashboard?.title ?? asset.summary.title), id: "data-preview" }]
            : dashboard.panels).map((panel) => {
            const dataset = dashboard?.queries.find((q) => q.key === panel.dataset_id)?.definition ?? ("Dataset" in definition.content ? definition.content.Dataset : null);
            const cached = data[panel.dataset_id];
            return dataset && cached?.key === dataKey(dataset)
              ? <ReportPanelView key={panel.id} panel={panel} dataset={dataset} selectionKey={dataKey(dataset)} state={{ status: "ready", result: cached.result }} />
              : <div key={panel.id} className="flex min-h-80 flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-muted p-8 text-center max-sm:min-h-56 max-sm:p-4"><p className="font-medium">{panel.title}</p><p className="max-w-sm text-sm text-muted-foreground">{t(busy ? "reports-loading-data" : "reports-preview-empty")}</p><Button variant="outline" disabled={busy} onClick={() => { setQueryKey(panel.dataset_id); setTab(EditorTab.Sql); }}>{t("reports-step-sql")}</Button></div>;
          })}
        </section>
        </div>
        </SectionSwitcher>
      <div className="sticky bottom-0 z-20 space-y-2 rounded-lg border bg-background p-3 shadow-sm max-sm:static max-sm:p-2">
        {error && <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>}
        {notice && <p className={uiText.help} role="status">{notice}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-auto text-sm max-sm:w-full" role="status">{t(!asset.summary.id ? "reports-temporary" : dirty ? "reports-unsaved" : asset.summary.published_version ? "reports-status-published" : "reports-status-unpublished", { version: asset.summary.published_version })}</span>
          <Button variant="outline" disabled={busy} onClick={cancel}><X aria-hidden="true" />{t(dirty ? "common-discard" : "common-cancel")}</Button>
          <Button variant="outline" disabled={busy || source !== null} onClick={exportDefinition}>{t("reports-export-definition")}</Button>
          <Button variant="outline" disabled={busy || source !== null || !selectedDataset} onClick={() => void perform(async () => {
            if (!selectedDataset) return;
            const result = await reportingApi.executeReportDataset({ asset: { profile_name: profile, asset_id: "" }, version: 0, dataset_id: preview && dashboard ? query?.key ?? "" : "", filters: preview ? previewFilters.current : [],
              purpose: ExecutionPurpose.Export, panel_id: "", action_index: 0, view_period: datasetViewPeriod(selectedDataset, preview ? previewPeriod.current : null), definition: preview?.definition ?? { schema_version: 1, content: { Dataset: selectedDataset } } });
            if (!alive.current) return;
            if (result.truncated) throw new Error(t("reports-export-incomplete"));
            const path = await save({ defaultPath: "report.csv", filters: [{ name: "CSV", extensions: ["csv"] }] });
            if (path && alive.current) await writeTextFile(path, "\uFEFF" + resultCsv(result, result.columns.map((column) => column.name)));
          })}>{t("reports-export-data")}</Button>
          <Button variant="outline" disabled={busy || archived || source !== null || !canSave} onClick={() => void perform(async () => { if (await saveCurrent()) setNotice(t("reports-draft-saved")); })}>{t(asset.summary.id ? "reports-save-changes" : "reports-save-report")}</Button>{!busy && !source && <Hint id="reports-storage-help" />}
          {asset.summary.id && <><Button variant="outline" disabled={busy || source !== null} onClick={() => void perform(async () => {
            const next = await reportingApi.saveReportDraft({ profile_name: profile, asset_id: "" }, 0, definition);
            if (alive.current) { adopt(next); await reload(); setNotice(t("reports-draft-saved")); }
          })}>{t("reports-save-as-new")}</Button>{!canSave && <Hint id="reports-copy-help" className="self-center" />}</>}
          {canPublish && <Button disabled={busy || archived || source !== null || dirty || !asset.summary.id} onClick={() => void guardReport(publishConfirmation(t, asset.summary), () => perform(async () => {
            const next = await reportingApi.publishReport(reference, asset.summary.draft_revision);
            if (alive.current) { adopt(next); setNotice(t("reports-published")); await reload(); if (dashboard) onPublished?.(next.summary.id); }
          }))}>{t("reports-publish")}</Button>}
          {(busy || source) && <span className={uiText.hint}>{t(busy ? "reports-author-working" : "reports-author-apply-before-save")}</span>}
        </div>
      </div>
    </>}
    {!definition && error && <ErrorAlert>{error}</ErrorAlert>}
  </div>;
}
