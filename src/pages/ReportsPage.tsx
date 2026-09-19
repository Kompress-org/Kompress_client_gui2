import { reportDeleteConfirmation } from "@/lib/deleteConfirmation";
import { Label } from "@/components/ui/label";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, BarChart3, Eye, FileInput, MoreHorizontal, Pencil, RefreshCw, Search, SquareTerminal } from "lucide-react";
import { api } from "@/api/tauri";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { useTranslation, translateError } from "@/i18n";
import { ChoiceField, ChoiceOption } from "@/components/reporting/EditorFields";
import { TabsContent } from "@/components/ui/tabs";
import { open as openFile, save } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { dirname, homeDir } from "@tauri-apps/api/path";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DashboardViewer } from "@/components/reporting/DashboardViewer";
import { ReportDesigner } from "@/components/reporting/ReportDesigner";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { AssetKind, ReadMode, type Asset, type AssetSummary, type ParameterBinding, type Definition } from "@/lib/reporting/contracts";
import { completeDefinition, definitionText, newReport, parseDefinition } from "@/lib/reporting/authoring";
import { reportSelections, type ViewerSelection } from "@/lib/reporting/viewer";
import AnalyticsPage from "./AnalyticsPage";
import { uiText } from "@/lib/uiText";
import { PageHeader } from "@/components/layout/PageHeader";
import { SectionSwitcher } from "@/components/layout/SectionSwitcher";
import { Placeholder } from "@/components/layout/Placeholder";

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
  const profiles = useWorkspace((state) => state.profiles);
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const reportId = params.get("report") ?? "";
  const requestedTool = params.get("tool");
  const tool: WorkspaceTool | null = requestedTool === "design" || requestedTool === "import" || requestedTool === "sql" ? requestedTool : null;
  const session = useMemo(() => reportSelections(scope), [scope]);
  const [assets, setAssets] = useState<AssetSummary[]>([]);
  const [temporary, setTemporary] = useState<{ key: number; definition: Definition } | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [selected, setSelected] = useState<Asset | null>(null);
  const [search, setSearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<AssetSummary | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const deleteName = deleteTarget ? reportDeleteConfirmation(deleteTarget.title) : "";
  const deleteConfirmed = !!deleteName && deleteConfirmation.trim().toLowerCase() === deleteName;
  const [libraryView, setLibraryView] = useState<"active" | "archived">("active");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [libraryLoading, setLibraryLoading] = useState(false);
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
  useEffect(() => {
    if (!profile) return;
    let current = true;
    setLibraryLoading(true);
    void api.listReportAssets(profile, true).then((response) => {
      if (current) { setAssets(response.assets); setCanManage(response.can_manage); }
    }).catch((error) => { if (current) setError(translateError(error)); }).finally(() => { if (current) setLibraryLoading(false); });
    return () => { current = false; };
  }, [profile, libraryRefresh]);
  useEffect(() => {
    setError("");
    if (!profile || !reportId) { setSelected(null); return; }
    let current = true;
    setLoading(true);
    void api.getReportAsset({ profile_name: profile, asset_id: reportId }, ReadMode.Published).then((asset) => {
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
  const archiveReport = (asset: AssetSummary) => void manageReport(async () => {
    const updated = await api.setReportArchived({ profile_name: profile, asset_id: asset.id }, asset.draft_revision, !asset.archived);
    if (alive.current) setAssets((assets) => assets.map((entry) => entry.id === asset.id ? updated.summary : entry));
  });
  const deleteReport = () => {
    if (!deleteTarget || !deleteConfirmed) return;
    const asset = deleteTarget;
    void manageReport(async () => {
      await api.deleteReportAsset({ profile_name: profile, asset_id: asset.id }, asset.draft_revision);
      if (alive.current) {
        setAssets((assets) => assets.filter((entry) => entry.id !== asset.id));
        setDeleteTarget(null);
      }
    });
  };
  const exportReport = (asset: AssetSummary) => void manageReport(async () => {
    const report = await api.getReportAsset({ profile_name: profile, asset_id: asset.id }, ReadMode.Draft);
    if (!alive.current) return;
    const text = definitionText(completeDefinition(report.definition, report.datasets));
    const path = await save({ defaultPath: `${asset.id}.json`, filters: [{ name: "JSON", extensions: ["json"] }] });
    if (path && alive.current) await writeTextFile(path, text);
  });
  const leaveDesigner = () => tool !== "design" || confirmDiscardUnsavedChanges(!!document.querySelector("[data-report-designer='true'][data-dirty='true']"));
  const create = async () => {
    if (operation.current || !profile || !leaveDesigner()) return;
    setTemporary({ key: Date.now(), definition: newReport(t("reports-new-report")) });
    setParams({ tool: "design" });
  };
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
  const changeSection = (value: ReportSection) => {
    if (working || !leaveDesigner()) return;
    if (tool === "design" && value !== "design") setTemporary(null);
    if (value === "library") { setParams({}); setLibraryRefresh((value) => value + 1); }
    else if (value === "view" && reportId) setParams({ report: reportId });
    else if (value === "design" || value === "import" || value === "sql") setParams(value === "design" && current ? { tool: value, edit: current.summary.id } : { tool: value });
    setError("");
  };
  const parent = location.state?.reportParent;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <PageHeader
        className="space-y-1"
        title={current?.summary.title ?? t("reports-title")}
        description={current?.summary.description ?? t("reports-navigation-intro")}
      />
      <div className="flex flex-wrap items-end gap-2">
        <ChoiceField className="w-full sm:w-60" label={t("reports-profile")} value={profile} disabled={working} onChange={([value]) => { if (leaveDesigner()) { setParams({}); useWorkspace.getState().setSelectedProfile(value); } }}>
          <ChoiceOption value="">{t("reports-choose-profile")}</ChoiceOption>{profiles.map((profile) => <ChoiceOption key={profile} value={profile}>{profile}</ChoiceOption>)}
        </ChoiceField>
        {reportId && parent && typeof parent.title === "string" && <Button variant="outline" onClick={() => navigate(-1)}><ArrowLeft />{t("reports-back-report", { report: parent.title })}</Button>}
        {reportId && <Button variant="ghost" onClick={() => { if (leaveDesigner()) { setParams({}); setLibraryRefresh((value) => value + 1); } }}>{t("reports-back-library")}</Button>}
        {!tool && (current
          ? <Button variant="outline" onClick={() => setParams({ tool: "design", edit: current.summary.id })}>{t("reports-edit-report")}</Button>
          : <Button disabled={!profile || working} onClick={() => void create()}>{t("reports-new-report")}</Button>)}
        {!reportId && !tool && <Button variant="outline" disabled={!profile || working} onClick={() => changeSection("import")}>{t("reports-nav-import")}</Button>}
        {!reportId && !tool && <Button variant="outline" disabled={working || libraryLoading || !profile} onClick={() => setLibraryRefresh((value) => value + 1)}><RefreshCw className={`mr-2 size-4 ${libraryLoading ? "animate-spin" : ""}`} />{t("reports-refresh")}</Button>}
      </div>
    </div>
    <SectionSwitcher
      value={section}
      onSwitch={changeSection}
      label={t("reports-title")}
      className="gap-4"
      sections={reportSections.map(({ value, labelKey, icon }) => {
        const Icon = icon;

        return {
          value,
          label: t(labelKey),
          icon: Icon ? <Icon /> : undefined,
          disabled: working || (value === "view" && !reportId),
        };
      })}
    >
      <div className="space-y-4">
      {section !== "view" && <p className="max-w-3xl text-sm text-muted-foreground">{t(`reports-nav-${section}-help`)}</p>}
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {!profile ? <p className="text-muted-foreground">{t("reports-choose-profile")}</p> : <>
    <TabsContent value="design"><ReportDesigner key={params.get("edit") ?? temporary?.key ?? "new"} profile={profile} initialAssetId={params.get("edit") ?? ""} initialDefinition={temporary?.definition} canPublish={canManage} onPublished={(id) => { setParams({ report: id }); setLibraryRefresh((value) => value + 1); setRefresh((value) => value + 1); }} /></TabsContent>
    <TabsContent value="import"><Card className="max-w-2xl">
      <CardHeader><CardTitle className="flex items-center gap-2"><FileInput className="size-5" />{t("reports-import-heading")}</CardTitle><CardDescription>{t("reports-import-help")}</CardDescription></CardHeader>
      <CardContent className="space-y-4"><Button disabled={working} onClick={() => void importDefinition()}><FileInput />{t(working ? "reports-author-working" : "reports-import-choose-file")}</Button><p className={uiText.help}>{t("reports-import-next")}</p></CardContent>
    </Card></TabsContent>
    <TabsContent value="sql"><AnalyticsPage profile={profile} /></TabsContent>
    <TabsContent value="view" className="space-y-4">
      {loading && <p role="status" className={uiText.help}>{t("reports-loading-data")}</p>}
      {current && <DashboardViewer key={`${reportId}:${location.key}`} asset={current} refresh={dataRefresh} initialSelection={session.get(`${reportId}@${location.key}`) ?? session.get(reportId)} onSelectionChange={remember} onRefresh={refreshReport} onOpen={open} />}
      {!loading && !current && error && <Button variant="outline" onClick={refreshReport}>{t("reports-refresh")}</Button>}
    </TabsContent>
    <TabsContent value="library" className="space-y-4">
      <div className="relative max-w-md"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input className="pl-9" aria-label={t("reports-search")} placeholder={t("reports-search")} value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      {libraryLoading && <p role="status" className={uiText.help}>{t("reports-loading-data")}</p>}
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
            {!libraryLoading && !reports.length && <Placeholder bordered>{t(search ? "reports-no-search-results" : view === "archived" ? "reports-no-archived" : "reports-no-active")}</Placeholder>}
            {reports.map((asset) => <Card key={asset.id} className="gap-0 py-4">
              <CardContent className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1"><h2 className="font-medium break-words">{asset.title}</h2><p className={uiText.help}>{t(asset.published_version ? "reports-status-published" : "reports-status-unpublished", { version: asset.published_version })}</p>{asset.description && <p className="line-clamp-2 text-sm text-muted-foreground">{asset.description}</p>}</div>
                <div className="flex items-center gap-2">
                  {!asset.archived && asset.published_version > 0 && <Button variant="outline" disabled={working} onClick={() => setParams({ report: asset.id })}>{t("reports-open-dashboard")}</Button>}
                  {asset.can_edit && <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="icon" disabled={working} aria-label={t("reports-row-actions", { report: asset.title })}><MoreHorizontal /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
                    {!asset.archived && <DropdownMenuItem onSelect={() => { setTemporary(null); setParams({ tool: "design", edit: asset.id }); }}>{t("reports-edit-report")}</DropdownMenuItem>}
                    <DropdownMenuItem onSelect={() => exportReport(asset)}>{t("reports-export-definition")}</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => archiveReport(asset)}>{t(asset.archived ? "reports-restore" : "reports-archive")}</DropdownMenuItem>
                    <DropdownMenuItem className="text-destructive" onSelect={() => { setError(""); setDeleteConfirmation(""); setDeleteTarget(asset); }}>{t("reports-delete")}</DropdownMenuItem>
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
    <Dialog open={deleteTarget !== null} onOpenChange={(open) => { if (!open && !working) setDeleteTarget(null); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t("reports-delete-title", { report: deleteTarget?.title ?? "" })}</DialogTitle><DialogDescription>{t("reports-delete-help")}</DialogDescription></DialogHeader>
        {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
        <div className="space-y-2">
          <Label htmlFor="delete-report-confirmation">{t("reports-delete-confirm", { report: deleteName })}</Label>
          <code className="block break-all rounded-md border bg-muted/30 px-3 py-2 text-sm font-semibold select-all">{deleteName}</code>
          <Input id="delete-report-confirmation" value={deleteConfirmation} disabled={working} onChange={(event) => setDeleteConfirmation(event.target.value)} placeholder={deleteName} autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} />
        </div>
        <DialogFooter><Button variant="outline" disabled={working} onClick={() => setDeleteTarget(null)}>{t("reports-delete-cancel")}</Button><Button variant="destructive" disabled={working || !deleteConfirmed} onClick={deleteReport}>{t(working ? "reports-author-working" : "reports-delete")}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}
