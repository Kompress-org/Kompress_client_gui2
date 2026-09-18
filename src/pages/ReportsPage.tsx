import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, BarChart3, RefreshCw, Search } from "lucide-react";
import { api } from "@/api/tauri";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { useTranslation, translateError } from "@/i18n";
import { ChoiceField, ChoiceOption } from "@/components/reporting/EditorFields";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DashboardViewer } from "@/components/reporting/DashboardViewer";
import { ReportDesigner } from "@/components/reporting/ReportDesigner";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { AssetKind, ReadMode, type Asset, type AssetSummary, type ParameterBinding } from "@/lib/reporting/contracts";
import { newReport } from "@/lib/reporting/authoring";
import { reportSelections, type ViewerSelection } from "@/lib/reporting/viewer";
import AnalyticsPage from "./AnalyticsPage";

type WorkspaceTool = "design" | "sql";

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
  const tool: WorkspaceTool | null = requestedTool === "design" || requestedTool === "sql" ? requestedTool : null;
  const session = useMemo(() => reportSelections(scope), [scope]);
  const [assets, setAssets] = useState<AssetSummary[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [selected, setSelected] = useState<Asset | null>(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [creating, setCreating] = useState(false);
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
    if (creating || !profile || !leaveDesigner()) return;
    setCreating(true); setError("");
    try {
      const asset = await api.saveReportDraft({ profile_name: profile, asset_id: "" }, 0, newReport(t("reports-new-report")));
      setParams({ tool: "design", edit: asset.summary.id });
    } catch (error) { setError(translateError(error)); }
    finally { setCreating(false); }
  };
  const parent = location.state?.reportParent;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{current?.summary.title ?? t("reports-title")}</h1>
        <p className="text-sm text-muted-foreground">{current?.summary.description ?? t("reports-intro")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ChoiceField className="w-full sm:w-60" label={t("reports-profile")} hideLabel value={profile} disabled={creating} onChange={([value]) => { if (leaveDesigner()) { setParams({}); useWorkspace.getState().setSelectedProfile(value); } }}>
          <ChoiceOption value="">{t("reports-choose-profile")}</ChoiceOption>{profiles.map((profile) => <ChoiceOption key={profile} value={profile}>{profile}</ChoiceOption>)}
        </ChoiceField>
        {reportId && parent && typeof parent.title === "string" && <Button variant="outline" onClick={() => navigate(-1)}><ArrowLeft className="mr-2 size-4" />{t("reports-back-report", { report: parent.title })}</Button>}
        {(reportId || tool) && <Button variant="ghost" onClick={() => { if (leaveDesigner()) { setParams({}); setLibraryRefresh((value) => value + 1); } }}>{t("reports-back-library")}</Button>}
        {canManage && !tool && (current
          ? <Button variant="outline" onClick={() => setParams({ tool: "design", edit: current.summary.id })}>{t("reports-edit-report")}</Button>
          : <Button disabled={!profile || creating} onClick={() => void create()}>{t("reports-new-report")}</Button>)}
        {canManage && !reportId && <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline">{t("reports-author-tools")}</Button></DropdownMenuTrigger><DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => { if (leaveDesigner()) setParams({ tool: "design" }); }}>{t("reports-manage")}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => { if (leaveDesigner()) setParams({ tool: "sql" }); }}>{t("reports-sql-workspace")}</DropdownMenuItem>
        </DropdownMenuContent></DropdownMenu>}
        {!reportId && !tool && <Button variant="outline" disabled={libraryLoading || !profile} onClick={() => setLibraryRefresh((value) => value + 1)}><RefreshCw className={`mr-2 size-4 ${libraryLoading ? "animate-spin" : ""}`} />{t("reports-refresh")}</Button>}
      </div>
    </div>
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {!profile ? <p className="text-muted-foreground">{t("reports-choose-profile")}</p> : tool && canManage ? tool === "design" ? <ReportDesigner key={params.get("edit") ?? "library"} profile={profile} initialAssetId={params.get("edit") ?? ""} onPublished={(id) => { setParams({ report: id }); setLibraryRefresh((value) => value + 1); setRefresh((value) => value + 1); }} /> : <AnalyticsPage /> : reportId ? <>
      {loading && <p role="status" className="text-sm text-muted-foreground">{t("reports-loading-data")}</p>}
      {current && <DashboardViewer key={`${reportId}:${location.key}`} asset={current} refresh={dataRefresh} initialSelection={session.get(`${reportId}@${location.key}`) ?? session.get(reportId)} onSelectionChange={remember} onRefresh={refreshReport} onOpen={open} />}
      {!loading && !current && error && <Button variant="outline" onClick={refreshReport}>{t("reports-refresh")}</Button>}
    </> : <>
      <div className="relative max-w-md"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input className="pl-9" aria-label={t("reports-search")} placeholder={t("reports-search")} value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      {libraryLoading && <p role="status" className="text-sm text-muted-foreground">{t("reports-loading-data")}</p>}
      {!libraryLoading && !dashboards.length && <div className="rounded-xl border border-dashed p-12 text-center text-muted-foreground"><BarChart3 className="mx-auto mb-3 size-8" /><p>{t(search ? "reports-no-search-results" : "reports-no-dashboards")}</p></div>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{dashboards.map((asset) => <Card key={asset.id} className="gap-3">
        <CardHeader><CardTitle className="text-lg">{asset.title}</CardTitle><CardDescription>{asset.description}</CardDescription></CardHeader>
        <CardContent><Button variant="outline" onClick={() => setParams({ report: asset.id })}>{t("reports-open-dashboard")}</Button></CardContent>
      </Card>)}</div>
    </>}
  </div>;
}
