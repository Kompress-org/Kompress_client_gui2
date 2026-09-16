import { useCallback, useEffect, useRef, useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { api } from "@/api/tauri";
import { useTranslation, translateError } from "@/i18n";
import { confirmDiscardUnsavedChanges, registerUnsavedDiscardHandler } from "@/lib/unsaved";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AssetKind, ReadMode, type Asset, type AssetSummary, type DatasetSnapshot, type Definition, type VersionSummary } from "@/lib/reporting/contracts";
import { newDashboard, newDataset } from "@/lib/reporting/designer";
import { DatasetEditor } from "./DatasetEditor";
import { DashboardEditor } from "./DashboardEditor";
import { DatasetPreview } from "./DatasetPreview";
import { DashboardViewer } from "./DashboardViewer";

export function ReportDesigner({ profile }: { profile: string }) {
  const { t } = useTranslation();
  const [assets, setAssets] = useState<AssetSummary[]>([]);
  const [asset, setAsset] = useState<Asset | null>(null);
  const [definition, setDefinition] = useState<Definition | null>(null);
  const [datasets, setDatasets] = useState<DatasetSnapshot[]>([]);
  const [datasetError, setDatasetError] = useState("");
  const [datasetLoading, setDatasetLoading] = useState(true);
  const [roles, setRoles] = useState<string[]>([]);
  const [users, setUsers] = useState<{ id: string; username: string }[]>([]);
  const [versions, setVersions] = useState<VersionSummary[]>([]);
  const [history, setHistory] = useState(false);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const alive = useRef(true);
  const dirty = !!definition && JSON.stringify(definition) !== JSON.stringify(asset?.definition);
  const reference = { profile_name: profile, asset_id: asset?.summary.id ?? "" };
  const selectedVersions = definition && "Dashboard" in definition.content ? definition.content.Dashboard.dataset_versions : [];
  const versionsKey = JSON.stringify(selectedVersions);
  const datasetIds = assets.filter((asset) => asset.kind === AssetKind.Dataset && !asset.archived && asset.published_version > 0);
  const datasetKey = JSON.stringify(datasetIds.map((asset) => [asset.id, asset.published_version]));
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => registerUnsavedDiscardHandler(() => { if (asset) setDefinition(structuredClone(asset.definition)); }), [asset]);
  const reload = useCallback(async () => {
    const response = await api.listReportAssets(profile, true);
    if (alive.current) setAssets(response.assets);
  }, [profile]);
  useEffect(() => {
    let current = true;
    void Promise.allSettled([api.listReportAssets(profile, true), api.listRoles(), api.listUsers()]).then(([assets, roles, users]) => {
      if (!current) return;
      const errors: string[] = [];
      if (assets.status === "fulfilled") setAssets(assets.value.assets); else errors.push(translateError(assets.reason));
      if (roles.status === "fulfilled") setRoles((roles.value.roles as { name: string }[]).map((role) => role.name)); else errors.push(translateError(roles.reason));
      if (users.status === "fulfilled") setUsers(users.value.users); else errors.push(translateError(users.reason));
      setError(errors.join("\n"));
    });
    return () => { current = false; };
  }, [profile]);
  useEffect(() => {
    let current = true;
    setDatasetError("");
    setDatasetLoading(true);
    void (async () => {
      const loaded: DatasetSnapshot[] = [];
      const errors: string[] = [];
      for (const summary of datasetIds) {
        if (!current) return;
        const version = selectedVersions.find((reference) => reference.dataset_id === summary.id)?.version ?? 0;
        try {
          const asset = await api.getReportAsset({ profile_name: profile, asset_id: summary.id }, version ? ReadMode.Version : ReadMode.Published, version);
          if ("Dataset" in asset.definition.content) loaded.push({ dataset_id: summary.id, version: asset.version, definition: asset.definition.content.Dataset });
        } catch (error) { errors.push(`${summary.title}: ${translateError(error)}`); }
      }
      if (current) { setDatasets(loaded); setDatasetError(errors.join("\n")); setDatasetLoading(false); }
    })();
    return () => { current = false; };
  }, [profile, datasetKey, versionsKey]);
  const perform = async (operation: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try { await operation(); } catch (error) { if (alive.current) setError(translateError(error)); }
    finally { if (alive.current) setBusy(false); }
  };
  const adopt = (next: Asset) => { setAsset(next); setDefinition(structuredClone(next.definition)); setPreview(false); setHistory(false); setVersions([]); };
  const saveCurrent = async (): Promise<Asset | null> => {
    if (!asset || !definition) return null;
    const next = dirty ? await api.saveReportDraft(reference, asset.summary.draft_revision, definition) : await api.getReportAsset(reference, ReadMode.Draft);
    if (!alive.current) return null;
    setAsset(next); setDefinition(structuredClone(next.definition));
    await reload();
    return alive.current ? next : null;
  };
  const create = (kind: AssetKind) => void perform(async () => {
    if (!confirmDiscardUnsavedChanges(dirty)) return;
    const definition = kind === AssetKind.Dataset ? newDataset(t("reports-new-dataset")) : newDashboard(t("reports-new-dashboard"), datasets[0].dataset_id);
    const next = await api.saveReportDraft({ profile_name: profile, asset_id: "" }, 0, definition);
    if (!alive.current) return;
    adopt(next); await reload();
  });
  const select = (id: string) => void perform(async () => {
    if (!confirmDiscardUnsavedChanges(dirty)) return;
    const next = await api.getReportAsset({ profile_name: profile, asset_id: id }, ReadMode.Draft);
    if (alive.current) adopt(next);
  });
  return <div className="space-y-5" data-report-designer="true" data-dirty={dirty ? "true" : undefined}>
    <div className="flex flex-wrap items-center gap-2">
      <select className="max-w-md rounded-md border bg-background px-3 py-2 text-sm" aria-label={t("reports-edit-asset")} value={asset?.summary.id ?? ""} disabled={busy} onChange={(event) => { if (event.target.value) select(event.target.value); }}>
        <option value="">{t("reports-edit-asset")}</option>{assets.map((asset) => <option key={asset.id} value={asset.id}>{t(asset.kind === AssetKind.Dataset ? "reports-dataset" : "reports-dashboard")} · {asset.title}{asset.archived ? ` (${t("reports-archived")})` : ""}</option>)}
      </select>
      <Button variant="outline" disabled={busy} onClick={() => create(AssetKind.Dataset)}>{t("reports-new-dataset")}</Button>
      <Button variant="outline" disabled={busy || datasetLoading || !datasets.length} onClick={() => create(AssetKind.Dashboard)}>{t("reports-new-dashboard")}</Button>
      <Button variant="outline" disabled={busy} onClick={() => void perform(async () => {
        if (!confirmDiscardUnsavedChanges(dirty)) return;
        const path = await open({ multiple: false, filters: [{ name: "JSON", extensions: ["json"] }] });
        if (!path || !alive.current) return;
        const text = await readTextFile(path);
        if (!alive.current) return;
        if (text.length > 1024 * 1024) throw new Error(t("reports-import-too-large"));
        const next = await api.importReportDefinition(profile, JSON.parse(text));
        if (!alive.current) return;
        adopt(next); await reload();
      })}>{t("reports-import-definition")}</Button>
    </div>
    {!datasets.length && <p className="text-sm text-muted-foreground">{t("reports-publish-dataset-first")}</p>}
    {datasetLoading && <p className="text-sm text-muted-foreground" role="status">{t("reports-loading-data")}</p>}
    {error && <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription></Alert>}
    {datasetError && <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap">{datasetError}</AlertDescription></Alert>}
    {notice && <p className="text-sm text-muted-foreground" role="status">{notice}</p>}
    {asset && definition && <>
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-lg border bg-background p-3">
        <span className="mr-auto text-sm text-muted-foreground">{t("reports-revision", { revision: asset.summary.draft_revision, version: asset.summary.published_version })}{dirty ? ` · ${t("reports-unsaved")}` : ""}</span>
        <Button disabled={busy || asset.summary.archived} onClick={() => void perform(async () => { if (await saveCurrent()) { setPreview(false); setNotice(t("reports-draft-saved")); } })}>{t("reports-save-draft")}</Button>
        <Button variant="outline" disabled={busy || datasetLoading || asset.summary.archived} onClick={() => void perform(async () => { if (await saveCurrent()) setPreview(true); })}>{t("reports-save-preview")}</Button>
        <Button variant="outline" disabled={busy || datasetLoading || dirty || asset.summary.archived} onClick={() => void perform(async () => {
          await api.publishReport(reference, asset.summary.draft_revision);
          if (!alive.current) return;
          const next = await api.getReportAsset(reference, ReadMode.Draft);
          if (!alive.current) return;
          adopt(next); setNotice(t("reports-published")); await reload();
        })}>{t("reports-publish")}</Button>
        <Button variant="ghost" disabled={busy} onClick={() => void perform(async () => { const response = await api.listReportVersions(reference); if (alive.current) { setVersions(response.versions); setHistory(!history); } })}>{t("reports-history")}</Button>
        <Button variant="ghost" disabled={busy} onClick={() => select(asset.summary.id)}>{t("reports-reload-draft")}</Button>
        <Button variant="ghost" disabled={busy || dirty} onClick={() => void perform(async () => {
          const path = await save({ defaultPath: `${asset.summary.id}.json`, filters: [{ name: "JSON", extensions: ["json"] }] });
          if (path && alive.current) await writeTextFile(path, JSON.stringify(definition, null, 2));
        })}>{t("reports-export-definition")}</Button>
        <Button variant="ghost" disabled={busy || dirty} onClick={() => void perform(async () => {
          const next = await api.setReportArchived(reference, asset.summary.draft_revision, !asset.summary.archived);
          if (!alive.current) return;
          adopt(next); await reload();
        })}>{t(asset.summary.archived ? "reports-unarchive" : "reports-archive")}</Button>
      </div>
      {history && <div className="space-y-2 rounded-lg border p-4">{versions.length === 0 && <p className="text-sm">{t("reports-no-versions")}</p>}{versions.map((version) => <div key={version.version} className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <span>{version.version} · {version.title} · {version.created_by} · {version.created_at}</span>
        <Button variant="outline" size="sm" disabled={busy || asset.summary.archived} onClick={() => void perform(async () => {
          if (!confirmDiscardUnsavedChanges(dirty)) return;
          const restored = await api.restoreReportDraft(reference, asset.summary.draft_revision, version.version);
          if (!alive.current) return;
          adopt(restored); setNotice(t("reports-restored")); await reload();
        })}>{t("reports-restore-draft")}</Button>
      </div>)}</div>}
      <fieldset disabled={busy || asset.summary.archived} className="min-w-0 space-y-5 disabled:opacity-70">
        {"Dataset" in definition.content ? <DatasetEditor profile={profile} dataset={definition.content.Dataset} onChange={(Dataset) => { setDefinition({ schema_version: 1, content: { Dataset } }); setPreview(false); }} />
          : <DashboardEditor profile={profile} dashboard={definition.content.Dashboard} datasets={datasets} dashboards={assets.filter((asset) => asset.kind === AssetKind.Dashboard && asset.published_version > 0 && !asset.archived)} roles={roles} users={users} onChange={(Dashboard) => { setDefinition({ schema_version: 1, content: { Dashboard } }); setPreview(false); }} />}
      </fieldset>
      {preview && !dirty && <section className="space-y-4 rounded-xl border p-4"><h2 className="text-lg font-semibold">{t("reports-preview")}</h2>
        {"Dataset" in asset.definition.content ? <DatasetPreview key={`${asset.summary.id}:${asset.summary.draft_revision}`} asset={asset} />
          : <DashboardViewer key={`${asset.summary.id}:${asset.summary.draft_revision}`} asset={asset} refresh={0} preview onRefresh={() => {}} onOpen={() => setNotice(t("reports-preview-navigation"))} />}
      </section>}
    </>}
  </div>;
}
