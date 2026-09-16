import { useCallback, useEffect, useRef, useState } from "react";
import { BarChart3, Database, RefreshCw, Search } from "lucide-react";
import { api } from "@/api/tauri";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { useTranslation, translateError } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DashboardViewer } from "@/components/reporting/DashboardViewer";
import { ReportDesigner } from "@/components/reporting/ReportDesigner";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { AssetKind, ReadMode, type Asset, type AssetSummary, type ParameterBinding } from "@/lib/reporting/contracts";
import AnalyticsPage from "./AnalyticsPage";

export default function ReportsPage() {
  const profile = useWorkspace((state) => state.selectedProfile);
  const server = useAuth((state) => state.serverId);
  const username = useAuth((state) => state.username);
  const role = useAuth((state) => state.role);
  const endpoint = useConnection((state) => state.endpoint);
  return <ReportWorkspace key={JSON.stringify([server, endpoint, username, role, profile])} profile={profile} />;
}

function ReportWorkspace({ profile }: { profile: string }) {
  const { t } = useTranslation();
  const profiles = useWorkspace((state) => state.profiles);
  const permissions = useAuth((state) => state.permissions);
  const [assets, setAssets] = useState<AssetSummary[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [selected, setSelected] = useState<Asset | null>(null);
  const [initialFilters, setInitialFilters] = useState<ParameterBinding[]>([]);
  const [search, setSearch] = useState("");
  const [sql, setSql] = useState(false);
  const [admin, setAdmin] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const generation = useRef(0);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; generation.current++; }; }, []);
  const load = useCallback(async (id?: string) => {
    if (!profile) return;
    const run = ++generation.current;
    setLoading(true); setError("");
    try {
      if (id) {
        const asset = await api.getReportAsset({ profile_name: profile, asset_id: id }, ReadMode.Published);
        if (!alive.current || run !== generation.current) return;
        setSelected(asset); setRefresh((value) => value + 1);
      } else {
        const response = await api.listReportAssets(profile);
        if (!alive.current || run !== generation.current) return;
        setAssets(response.assets); setCanManage(response.can_manage);
      }
    } catch (error) {
      if (alive.current && run === generation.current) { setError(translateError(error)); if (id) setSelected(null); }
    } finally { if (alive.current && run === generation.current) setLoading(false); }
  }, [profile]);
  useEffect(() => { void load(); }, [load]);
  const refreshReport = useCallback(() => { if (selected) void load(selected.summary.id); }, [load, selected?.summary.id]);
  const open = (asset: Asset, filters: ParameterBinding[]) => { generation.current++; setLoading(false); setSelected(asset); setInitialFilters(filters); setRefresh((value) => value + 1); setError(""); };
  const dashboards = assets.filter((asset) => asset.kind === AssetKind.Dashboard && asset.published_version > 0 && !asset.archived && `${asset.title} ${asset.description}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  const leaveDesigner = () => !admin || confirmDiscardUnsavedChanges(!!document.querySelector("[data-report-designer='true'][data-dirty='true']"));
  return <div className="mx-auto w-full max-w-[1600px] space-y-6 p-4 md:p-6">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{selected?.summary.title ?? t("reports-title")}</h1>
        <p className="text-sm text-muted-foreground">{selected?.summary.description ?? t("reports-intro")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label={t("reports-profile")} className="rounded-md border bg-background px-3 py-2 text-sm" value={profile} onChange={(event) => { if (leaveDesigner()) useWorkspace.getState().setSelectedProfile(event.target.value); }}>
          <option value="">{t("reports-choose-profile")}</option>{profiles.map((profile) => <option key={profile} value={profile}>{profile}</option>)}
        </select>
        {(selected || sql || admin) && <Button variant="outline" onClick={() => { if (!leaveDesigner()) return; generation.current++; setSelected(null); setInitialFilters([]); setSql(false); setAdmin(false); void load(); }}>{t("reports-back-library")}</Button>}
        {!selected && !sql && !admin && (canManage || permissions.some((permission) => permission.object.startsWith("data:") && permission.action === "read")) && <Button variant="outline" onClick={() => setSql(true)}><Database className="mr-2 size-4" />{t("reports-sql-workspace")}</Button>}
        {canManage && !admin && <Button variant="outline" onClick={() => { generation.current++; setLoading(false); setError(""); setSql(false); setSelected(null); setAdmin(true); }}>{t("reports-manage")}</Button>}
        <Button variant="outline" disabled={loading || !profile} onClick={() => selected ? refreshReport() : void load()}><RefreshCw className={`mr-2 size-4 ${loading ? "animate-spin" : ""}`} />{t("reports-refresh")}</Button>
      </div>
    </div>
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {!profile ? <p className="text-muted-foreground">{t("reports-choose-profile")}</p> : admin ? <ReportDesigner profile={profile} /> : sql ? <AnalyticsPage /> : selected ? <DashboardViewer
      key={`${selected.summary.id}:${selected.version}:${JSON.stringify(initialFilters)}`} asset={selected} refresh={refresh} initialFilters={initialFilters} onRefresh={refreshReport} onOpen={open} /> : <>
      <div className="relative max-w-md"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input className="pl-9" aria-label={t("reports-search")} placeholder={t("reports-search")} value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      {loading && <p role="status" className="text-sm text-muted-foreground">{t("reports-loading-data")}</p>}
      {!loading && !dashboards.length && <div className="rounded-xl border border-dashed p-12 text-center text-muted-foreground"><BarChart3 className="mx-auto mb-3 size-8" /><p>{t("reports-no-dashboards")}</p></div>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{dashboards.map((asset) => <Card key={asset.id} className="gap-3">
        <CardHeader><CardTitle className="text-lg">{asset.title}</CardTitle><CardDescription>{asset.description}</CardDescription></CardHeader>
        <CardContent><Button variant="outline" disabled={loading} onClick={() => { setInitialFilters([]); void load(asset.id); }}>{t("reports-open-dashboard")}</Button></CardContent>
      </Card>)}</div>
    </>}
  </div>;
}
