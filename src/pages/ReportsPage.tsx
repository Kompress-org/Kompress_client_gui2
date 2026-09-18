import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, BarChart3, FileInput, Pencil, RefreshCw, Search, SquareTerminal } from "lucide-react";
import { api } from "@/api/tauri";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { useTranslation, translateError } from "@/i18n";
import { ChoiceField, ChoiceOption } from "@/components/reporting/EditorFields";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { open as openFile } from "@tauri-apps/plugin-dialog";
import { readTextFile } from "@tauri-apps/plugin-fs";
import { dirname, homeDir } from "@tauri-apps/api/path";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DashboardViewer } from "@/components/reporting/DashboardViewer";
import { ReportDesigner } from "@/components/reporting/ReportDesigner";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { AssetKind, ReadMode, type Asset, type AssetSummary, type ParameterBinding, type Definition } from "@/lib/reporting/contracts";
import { newReport, parseDefinition } from "@/lib/reporting/authoring";
import { reportSelections, type ViewerSelection } from "@/lib/reporting/viewer";
import AnalyticsPage from "./AnalyticsPage";

const reportDirectoryKey = "reports:lastImportDirectory";

type WorkspaceTool = "design" | "import" | "sql";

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
    void api.listReportAssets(profile).then((response) => {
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
  const dashboards = assets.filter((asset) => asset.kind === AssetKind.Dashboard && asset.published_version > 0 && !asset.archived && `${asset.title} ${asset.description}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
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
  const section = tool ?? (reportId ? "view" : "library");
  const changeSection = (value: string) => {
    if (value === section || working || !leaveDesigner()) return;
    if (tool === "design" && value !== "design") setTemporary(null);
    if (value === "library") { setParams({}); setLibraryRefresh((value) => value + 1); }
    else if (value === "view" && reportId) setParams({ report: reportId });
    else if (value === "design" || value === "import" || value === "sql") setParams(value === "design" && current ? { tool: value, edit: current.summary.id } : { tool: value });
    setError("");
  };
  const parent = location.state?.reportParent;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{current?.summary.title ?? t("reports-title")}</h1>
        <p className="text-sm text-muted-foreground">{current?.summary.description ?? t("reports-navigation-intro")}</p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <ChoiceField className="w-full sm:w-60" label={t("reports-profile")} value={profile} disabled={working} onChange={([value]) => { if (leaveDesigner()) { setParams({}); useWorkspace.getState().setSelectedProfile(value); } }}>
          <ChoiceOption value="">{t("reports-choose-profile")}</ChoiceOption>{profiles.map((profile) => <ChoiceOption key={profile} value={profile}>{profile}</ChoiceOption>)}
        </ChoiceField>
        {reportId && parent && typeof parent.title === "string" && <Button variant="outline" onClick={() => navigate(-1)}><ArrowLeft className="mr-2 size-4" />{t("reports-back-report", { report: parent.title })}</Button>}
        {reportId && <Button variant="ghost" onClick={() => { if (leaveDesigner()) { setParams({}); setLibraryRefresh((value) => value + 1); } }}>{t("reports-back-library")}</Button>}
        {!tool && (current
          ? <Button variant="outline" onClick={() => setParams({ tool: "design", edit: current.summary.id })}>{t("reports-edit-report")}</Button>
          : <Button disabled={!profile || working} onClick={() => void create()}>{t("reports-new-report")}</Button>)}
        {!reportId && !tool && <Button variant="outline" disabled={libraryLoading || !profile} onClick={() => setLibraryRefresh((value) => value + 1)}><RefreshCw className={`mr-2 size-4 ${libraryLoading ? "animate-spin" : ""}`} />{t("reports-refresh")}</Button>}
      </div>
    </div>
    <Tabs value={section} onValueChange={changeSection} className="gap-4">
      <TabsList className="flex w-full flex-wrap justify-start sm:w-fit" aria-label={t("reports-title")}>
        <TabsTrigger value="library" disabled={working}><BarChart3 className="size-4" />{t("reports-nav-library")}</TabsTrigger>
        <TabsTrigger value="view" disabled={working || !reportId}>{t("reports-nav-view")}</TabsTrigger>
        <TabsTrigger value="design" disabled={working}><Pencil className="size-4" />{t("reports-nav-design")}</TabsTrigger>
        <TabsTrigger value="import" disabled={working}><FileInput className="size-4" />{t("reports-nav-import")}</TabsTrigger>
        <TabsTrigger value="sql" disabled={working}><SquareTerminal className="size-4" />{t("reports-nav-sql")}</TabsTrigger>
      </TabsList>
      <div className="space-y-4">
      {section !== "view" && <p className="max-w-3xl text-sm text-muted-foreground">{t(`reports-nav-${section}-help`)}</p>}
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {!profile ? <p className="text-muted-foreground">{t("reports-choose-profile")}</p> : <>
    <TabsContent value="design"><ReportDesigner key={params.get("edit") ?? temporary?.key ?? "new"} profile={profile} initialAssetId={params.get("edit") ?? ""} initialDefinition={temporary?.definition} canPublish={canManage} onPublished={(id) => { setParams({ report: id }); setLibraryRefresh((value) => value + 1); setRefresh((value) => value + 1); }} /></TabsContent>
    <TabsContent value="import"><Card className="max-w-2xl">
      <CardHeader><CardTitle className="flex items-center gap-2"><FileInput className="size-5" />{t("reports-import-heading")}</CardTitle><CardDescription>{t("reports-import-help")}</CardDescription></CardHeader>
      <CardContent className="space-y-4"><Button disabled={working} onClick={() => void importDefinition()}><FileInput className="mr-2 size-4" />{t(working ? "reports-author-working" : "reports-import-choose-file")}</Button><p className="text-sm text-muted-foreground">{t("reports-import-next")}</p></CardContent>
    </Card></TabsContent>
    <TabsContent value="sql"><AnalyticsPage profile={profile} /></TabsContent>
    <TabsContent value="view" className="space-y-4">
      {loading && <p role="status" className="text-sm text-muted-foreground">{t("reports-loading-data")}</p>}
      {current && <DashboardViewer key={`${reportId}:${location.key}`} asset={current} refresh={dataRefresh} initialSelection={session.get(`${reportId}@${location.key}`) ?? session.get(reportId)} onSelectionChange={remember} onRefresh={refreshReport} onOpen={open} />}
      {!loading && !current && error && <Button variant="outline" onClick={refreshReport}>{t("reports-refresh")}</Button>}
    </TabsContent>
    <TabsContent value="library" className="space-y-4">
      <div className="relative max-w-md"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input className="pl-9" aria-label={t("reports-search")} placeholder={t("reports-search")} value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      {libraryLoading && <p role="status" className="text-sm text-muted-foreground">{t("reports-loading-data")}</p>}
      {!libraryLoading && !dashboards.length && <div className="rounded-xl border border-dashed p-12 text-center text-muted-foreground"><BarChart3 className="mx-auto mb-3 size-8" /><p>{t(search ? "reports-no-search-results" : "reports-no-dashboards")}</p></div>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{dashboards.map((asset) => <Card key={asset.id} className="gap-3">
        <CardHeader><CardTitle className="text-lg">{asset.title}</CardTitle><CardDescription>{asset.description}</CardDescription></CardHeader>
        <CardContent><Button variant="outline" disabled={working} onClick={() => setParams({ report: asset.id })}>{t("reports-open-dashboard")}</Button></CardContent>
      </Card>)}</div>
    </TabsContent>
    </>}
      </div>
    </Tabs>
  </div>;
}
