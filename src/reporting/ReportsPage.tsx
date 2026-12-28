import { PageLayout, PageHeaderRow } from "@/shared/layout/PageLayout";
import { reportDeleteConfirmation } from "@/shared/utils/deleteConfirmation";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { archiveConfirmation } from "@/reporting/lib/reportConfirmation";
import { Label } from "@/shared/ui/label";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, BarChart3, Eye, FileInput, MoreHorizontal, Pencil, Search, SquareTerminal } from "lucide-react";
import { reportingApi } from "@/reporting/api";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { useWorkspace } from "@/workspace/store";
import { useTranslation, translateError } from "@/i18n";
import { TabsContent } from "@/shared/ui/tabs";
import { open as openFile, save } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { dirname, homeDir } from "@tauri-apps/api/path";
import { Button } from "@/shared/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { Input } from "@/shared/ui/input";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { DashboardViewer } from "@/reporting/components/DashboardViewer";
import { ReportDesigner } from "@/reporting/components/ReportDesigner";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { AssetKind, ReadMode, type Asset, type AssetSummary, type ParameterBinding, type Definition } from "@/reporting/lib/contracts";
import { completeDefinition, definitionText, parseDefinition } from "@/reporting/lib/authoring";
import { reportSelections, type ViewerSelection } from "@/reporting/lib/viewer";
import AnalyticsPage from "./AnalyticsPage";
import { uiText } from "@/shared/utils/uiText";
import { Hint } from "@/shared/ui/hint";
import { PageHeader } from "@/shared/layout/PageHeader";
import { SectionSwitcher } from "@/shared/layout/SectionSwitcher";
import { Placeholder } from "@/shared/layout/Placeholder";
import { ConfirmDialog } from "@/shared/layout/ConfirmDialog";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";

const reportDirectoryKey = "reports:lastImportDirectory";

type WorkspaceTool = "design" | "import" | "sql";
type ReportSection = "library" | "view" | WorkspaceTool;

type ReportSectionDefinition = {
  value: ReportSection;
  labelKey: "reports-nav-library" | "reports-nav-view" | "reports-nav-design" | "reports-nav-import" | "reports-nav-sql";
  icon?: ComponentType<{ className?: string }>;
};

const reportSections: readonly ReportSectionDefinition[] = [
  { value: "library", labelKey: "reports-nav-library", icon: BarChart3 },
  { value: "view", labelKey: "reports-nav-view", icon: Eye },
  { value: "design", labelKey: "reports-nav-design", icon: Pencil },
  { value: "import", labelKey: "reports-nav-import", icon: FileInput },
  { value: "sql", labelKey: "reports-nav-sql", icon: SquareTerminal },
];

export default function ReportsPage() {
  const profile = useWorkspace((state) => state.selectedProfile);
  const server = useAuth((state) => state.serverId);
  const username = useAuth((state) => state.username);
  const role = useAuth((state) => state.role);
  const endpoint = useConnection((state) => state.endpoint);
  const scope = JSON.stringify([server, endpoint, username, role, profile]);
  return <ReportWorkspace key={scope} profile={profile} scope={scope} />;
}

function ReportWorkspace({ profile, scope }: { profile: string; scope: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const reportId = params.get("report") ?? "";
  const requestedTool = params.get("tool");
  const tool: WorkspaceTool | null = requestedTool === "design" || requestedTool === "import" || requestedTool === "sql" ? requestedTool : null;
  const session = useMemo(() => reportSelections(scope), [scope]);
  const [assets, setAssets] = useState<AssetSummary[]>([]);
  const [temporary, setTemporary] = useState<{ key: number; definition?: Definition } | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [selected, setSelected] = useState<Asset | null>(null);
  const [search, setSearch] = useState("");
  const profiles = useWorkspace((state) => state.profiles);
  const [sourceProfile, setSourceProfile] = useState("");
  const [sourceAssets, setSourceAssets] = useState<AssetSummary[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<AssetSummary | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const deleteName = deleteTarget ? reportDeleteConfirmation(deleteTarget.title) : "";
  const deleteConfirmed = !!deleteName && deleteConfirmation.trim().toLowerCase() === deleteName;
  const [libraryView, setLibraryView] = useState<"active" | "archived">("active");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryReady, setLibraryReady] = useState(false);
  const [working, setWorking] = useState(false);
  const [importDirectory, setImportDirectory] = useState(() => {
    try { return localStorage.getItem(reportDirectoryKey) ?? ""; } catch { return ""; }
  });
  const alive = useRef(true);
  const operation = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const [refresh, setRefresh] = useState(0);
  const [dataRefresh, setDataRefresh] = useState(0);
  const [libraryRefresh, setLibraryRefresh] = useState(0);
  const [reportRefreshContainer, setReportRefreshContainer] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!profile) return;
    let current = true;
    setLibraryLoading(true);
    void reportingApi.listReportAssets(profile, true).then((response) => {
      if (current) { setAssets(response.assets); setCanManage(response.can_manage); setLibraryReady(true); }
    }).catch((error) => { if (current) setError(translateError(error)); }).finally(() => { if (current) setLibraryLoading(false); });
    return () => { current = false; };
  }, [profile, libraryRefresh]);
  useEffect(() => {
    setError("");
    if (!profile || !reportId) { setSelected(null); return; }
    let current = true;
    setLoading(true);
    void reportingApi.getReportAsset({ profile_name: profile, asset_id: reportId }, ReadMode.Published).then((asset) => {
      if (current) { setSelected(asset); setDataRefresh((value) => value + 1); }
    }).catch((error) => { if (current) setError(translateError(error)); }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [profile, reportId, refresh]);
  const refreshReport = useCallback(() => setRefresh((value) => value + 1), []);
  const remember = useCallback((selection: ViewerSelection) => {
    session.set(reportId, selection); session.set(`${reportId}@${location.key}`, selection);
  }, [session, reportId, location.key]);
  const current = selected?.summary.id === reportId ? selected : null;
  const open = (asset: Asset, filters: ParameterBinding[]) => {
    session.open(asset.summary.id, filters, asset.version);
    setParams({ report: asset.summary.id }, { state: current ? { reportParent: { title: current.summary.title, id: current.summary.id } } : null });
  };
  const dashboards = assets.filter((asset) => asset.kind === AssetKind.Dashboard && `${asset.title} ${asset.description}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  const manageReport = async (action: () => Promise<void>) => {
    if (operation.current) return;
    operation.current = true; setWorking(true); setError("");
    try { await action(); }
    catch (error) { if (alive.current) setError(translateError(error)); }
    finally { operation.current = false; if (alive.current) setWorking(false); }
  };
  const guardArchive = useGuardedAction(profile, location.key, assets, libraryView, working);
  const archiveReport = (asset: AssetSummary) => void guardArchive(archiveConfirmation(t, asset), () => manageReport(async () => {
    const updated = await reportingApi.setReportArchived({ profile_name: profile, asset_id: asset.id }, asset.draft_revision, !asset.archived);
    if (alive.current) setAssets((assets) => assets.map((entry) => entry.id === asset.id ? updated.summary : entry));
  }));
  const deleteReport = () => {
    if (!deleteTarget || !deleteConfirmed) return;
    const asset = deleteTarget;
    void manageReport(async () => {
      await reportingApi.deleteReportAsset({ profile_name: profile, asset_id: asset.id }, asset.draft_revision);
      if (alive.current) {
        setAssets((assets) => assets.filter((entry) => entry.id !== asset.id));
        setDeleteTarget(null);
      }
    });
  };
  const exportReport = (asset: AssetSummary) => void manageReport(async () => {
    const report = await reportingApi.getReportAsset({ profile_name: profile, asset_id: asset.id }, ReadMode.Draft);
    if (!alive.current) return;
    const text = definitionText(completeDefinition(report.definition, report.datasets));
    const path = await save({ defaultPath: `${asset.id}.json`, filters: [{ name: "JSON", extensions: ["json"] }] });
    if (path && alive.current) await writeTextFile(path, text);
  });
  const leaveEditor = async () => {
    if (tool !== "design" && tool !== "sql") return true;
    const dirty = document.querySelector("[data-report-designer][data-dirty='true'], [data-analytics-editor][data-dirty='true']");
    return await confirmDiscardUnsavedChanges(!!dirty) && alive.current;
  };
  const create = async () => {
    if (operation.current || !profile || !await leaveEditor()) return;
    setTemporary({ key: Date.now() });
    setParams({ tool: "design" });
  };
  useEffect(() => {
    setSourceAssets([]);
    if (!sourceProfile) return;
    let current = true;
    void reportingApi.listReportAssets(sourceProfile, false).then((response) => { if (current) setSourceAssets(response.assets); })
      .catch((error) => { if (current) setError(translateError(error)); });
    return () => { current = false; };
  }, [sourceProfile]);
  const existingTitles = new Set(assets.map((asset) => asset.title.trim().toLocaleLowerCase()));
  const importable = sourceAssets.filter((asset) => !existingTitles.has(asset.title.trim().toLocaleLowerCase()));
  const importFromProfile = (asset: AssetSummary) => void manageReport(async () => {
    const report = await reportingApi.getReportAsset({ profile_name: sourceProfile, asset_id: asset.id }, ReadMode.Draft);
    if (!alive.current) return;
    setTemporary({ key: Date.now(), definition: completeDefinition(report.definition, report.datasets) });
    setParams({ tool: "design" });
  });
  const importDefinition = async () => {
    if (operation.current || !profile) return;
    operation.current = true; setWorking(true); setError("");
    try {
      const path = await openFile({ defaultPath: importDirectory || await homeDir(), multiple: false, filters: [{ name: "JSON", extensions: ["json"] }] });
      if (!path || !alive.current) return;
      const directory = await dirname(path);
      if (!alive.current) return;
      setImportDirectory(directory);
      try { localStorage.setItem(reportDirectoryKey, directory); } catch {}
      const definition = parseDefinition(await readTextFile(path));
      if (!alive.current) return;
      setTemporary({ key: Date.now(), definition });
      setParams({ tool: "design" });
    } catch (error) { if (alive.current) setError(translateError(error)); }
    finally { operation.current = false; if (alive.current) setWorking(false); }
  };
  const section: ReportSection = tool ?? (reportId ? "view" : "library");
  const changeSection = async (value: ReportSection) => {
    if (working || !await leaveEditor()) return;
    if (tool === "design" && value !== "design") setTemporary(null);
    if (value === "library") { setParams({}); setLibraryRefresh((value) => value + 1); }
    else if (value === "view" && reportId) setParams({ report: reportId });
    else if (value === "design" || value === "import" || value === "sql") setParams(value === "design" && current ? { tool: value, edit: current.summary.id, report: current.summary.id } : { tool: value });
    setError("");
  };
  const parent = location.state?.reportParent;
  return <PageLayout>
    <PageHeaderRow>
      <PageHeader
        title={current?.summary.title ?? t("reports-title")}
        description={current?.summary.description}
        hint={current?.summary.description == null ? "reports-navigation-intro" : undefined}
      />
      <div className="flex flex-wrap items-end gap-2">
        {reportId && parent && typeof parent.title === "string" && <Button variant="outline" onClick={async () => { if (await leaveEditor()) navigate(-1); }}><ArrowLeft />{t("reports-back-report", { report: parent.title })}</Button>}
        {reportId && <Button variant="ghost" onClick={async () => { if (await leaveEditor()) { setParams({}); setLibraryRefresh((value) => value + 1); } }}>{t("reports-back-library")}</Button>}
        {!tool && (current
          ? <Button variant="outline" onClick={() => setParams({ tool: "design", edit: current.summary.id, report: current.summary.id })}>{t("reports-edit-report")}</Button>
          : <Button disabled={!profile || working} onClick={() => void create()}>{t("reports-new-report")}</Button>)}
        {!reportId && !tool && <Button variant="outline" disabled={!profile || working} onClick={() => changeSection("import")}>{t("reports-nav-import")}</Button>}
        {!reportId && !tool && <RefreshButton label={t("reports-refresh")} loading={libraryLoading || working} disabled={!profile} onRefresh={() => setLibraryRefresh((value) => value + 1)} />}
        {reportId && !tool && <div ref={setReportRefreshContainer}>
          {!current && <RefreshButton label={t("reports-refresh")} loading={loading || working} disabled={!profile} onRefresh={refreshReport} />}
        </div>}
      </div>
    </PageHeaderRow>
    <SectionSwitcher
      value={section}
      onSwitch={changeSection}
      label={t("reports-title")}
      className="gap-4"
      sections={reportSections.map(({ value, labelKey, icon }) => {
        const Icon = icon;

        return {
          value,
          label: <>{t(labelKey)}{value !== "view" && <Hint id={value === "library" ? "reports-nav-library-help" : value === "design" ? "reports-nav-design-help" : value === "import" ? "reports-nav-import-help" : "reports-nav-sql-help"} />}</>,
          icon: Icon ? <Icon /> : undefined,
          disabled: working || (value === "view" && !reportId),
        };
      })}
    >
      <div className="space-y-4">
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {!profile ? <p className="text-muted-foreground">{t("reports-choose-profile")}</p> : <>
    <TabsContent value="design"><ReportDesigner key={params.get("edit") ?? temporary?.key ?? "new"} profile={profile} initialAssetId={params.get("edit") ?? ""} initialDefinition={temporary?.definition} canPublish={canManage} onCancel={() => {
      setTemporary(null); setParams(reportId ? { report: reportId } : {}); setLibraryRefresh((value) => value + 1); setError("");
    }} onPublished={(id) => { setParams({ report: id }); setLibraryRefresh((value) => value + 1); setRefresh((value) => value + 1); }} /></TabsContent>
    <TabsContent value="import"><Card className="max-w-2xl">
      <CardHeader><CardTitle className="flex flex-wrap items-center gap-2"><FileInput className="size-5" />{t("reports-import-heading")}<Hint id="reports-import-help" /></CardTitle></CardHeader>
      <CardContent className="space-y-4"><div className="flex flex-wrap items-center gap-1.5"><Button disabled={working} onClick={() => void importDefinition()}><FileInput />{t(working ? "reports-author-working" : "reports-import-choose-file")}</Button><Hint id="reports-import-next" /></div>
        <div className="space-y-2 border-t pt-4">
          <h3 className="text-sm font-medium">{t("reports-import-other-profile")}</h3>
          <select className="h-9 rounded-md border border-input bg-background px-2 max-sm:w-full" aria-label={t("reports-import-other-profile")} value={sourceProfile} onChange={(event) => setSourceProfile(event.target.value)}>
            <option value="">{t("reports-import-pick-profile")}</option>
            {profiles.filter((name) => name !== profile).map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          {sourceProfile && importable.length === 0 && <p className={uiText.help}>{t("reports-import-none-new")}</p>}
          <div className="grid gap-1">
            {importable.map((asset) => <Button key={asset.id} variant="outline" className="justify-start" disabled={working} onClick={() => importFromProfile(asset)}>{asset.title}</Button>)}
          </div>
        </div></CardContent>
    </Card></TabsContent>
    <TabsContent value="sql"><AnalyticsPage profile={profile} /></TabsContent>
    <TabsContent value="view" className="space-y-4">
      {loading && !current && <LoadingStatus label={t("reports-loading-data")} />}
      {current && <DashboardViewer key={`${reportId}:${location.key}`} asset={current} refresh={dataRefresh} refreshing={loading} refreshContainer={reportRefreshContainer} initialSelection={session.get(`${reportId}@${location.key}`) ?? session.get(reportId)} onSelectionChange={remember} onRefresh={refreshReport} onOpen={open} />}
    </TabsContent>
    <TabsContent value="library" className="space-y-4">
      <div className="relative max-w-md"><Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" /><Input className="pl-9" aria-label={t("reports-search")} placeholder={t("reports-search")} value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      <SectionSwitcher
        value={libraryView}
        onSwitch={setLibraryView}
        label={t("reports-library-status")}
        sections={[
          { value: "active", label: t("reports-active"), disabled: working },
          { value: "archived", label: t("reports-archived"), disabled: working },
        ]}
      >
        {(["active", "archived"] as const).map((view) => {
          const reports = dashboards.filter((asset) => asset.archived === (view === "archived"));
          return <TabsContent key={view} value={view} className="space-y-3">
            {!reports.length && (libraryLoading && !libraryReady ? <LoadingStatus label={t("reports-loading-data")} /> : <Placeholder bordered>{t(search ? "reports-no-search-results" : view === "archived" ? "reports-no-archived" : "reports-no-active")}</Placeholder>)}
            {reports.map((asset) => <Card key={asset.id} className="gap-0 py-4">
              <CardContent className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-[min(100%,16rem)] flex-1"><h2 className="font-medium break-words">{asset.title}</h2><p className={uiText.help}>{t(asset.published_version ? "reports-status-published" : "reports-status-unpublished", { version: asset.published_version })}</p>{asset.description && <p className="line-clamp-2 text-sm text-muted-foreground">{asset.description}</p>}</div>
                <div className="flex flex-wrap items-center gap-2">
                  {!asset.archived && asset.published_version > 0 && <Button variant="outline" disabled={working} onClick={() => setParams({ report: asset.id })}>{t("reports-open-dashboard")}</Button>}
                  {asset.can_edit && <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="icon" disabled={working} aria-label={t("reports-row-actions", { report: asset.title })}><MoreHorizontal /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
                    {!asset.archived && <DropdownMenuItem onSelect={() => { setTemporary(null); setParams({ tool: "design", edit: asset.id }); }}>{t("reports-edit-report")}</DropdownMenuItem>}
                    <DropdownMenuItem onSelect={() => exportReport(asset)}>{t("reports-export-definition")}</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => archiveReport(asset)}>{t(asset.archived ? "reports-restore" : "reports-archive")}</DropdownMenuItem>
                    <DropdownMenuItem className="text-destructive-text" onSelect={() => { setError(""); setDeleteConfirmation(""); setDeleteTarget(asset); }}>{t("reports-delete")}</DropdownMenuItem>
                  </DropdownMenuContent></DropdownMenu>}
                </div>
              </CardContent>
            </Card>)}
          </TabsContent>;
        })}
      </SectionSwitcher>
    </TabsContent>
    </>}
      </div>
    </SectionSwitcher>
    <ConfirmDialog
      open={deleteTarget !== null}
      onOpenChange={(open) => { if (!open && !working) setDeleteTarget(null); }}
      title={t("reports-delete-title", { report: deleteTarget?.title ?? "" })}
      description={t("reports-delete-help")}
      confirmLabel={t(working ? "reports-author-working" : "reports-delete")}
      cancelLabel={t("reports-delete-cancel")}
      destructive
      busy={working}
      disabled={!deleteConfirmed}
      onConfirm={deleteReport}
    >
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <div className="space-y-2">
        <Label htmlFor="delete-report-confirmation">{t("reports-delete-confirm", { report: deleteName })}</Label>
          <code className="block break-all rounded-md border bg-muted px-3 py-2 text-sm font-semibold select-all">{deleteName}</code>
        <Input id="delete-report-confirmation" value={deleteConfirmation} disabled={working} onChange={(event) => setDeleteConfirmation(event.target.value)} placeholder={deleteName} autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} />
      </div>
    </ConfirmDialog>
  </PageLayout>;
}
