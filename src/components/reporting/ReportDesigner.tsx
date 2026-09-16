import { useCallback, useEffect, useRef, useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { api } from "@/api/tauri";
import { useTranslation, translateError } from "@/i18n";
import { confirmDiscardUnsavedChanges, registerUnsavedDiscardHandler } from "@/lib/unsaved";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AssetKind, ReadMode, type Asset, type AssetSummary, type Definition, type VersionSummary } from "@/lib/reporting/contracts";
import { newDataset, nextKey } from "@/lib/reporting/designer";
import { completeDefinition, definitionText, EditorTab, newReport, parseDefinition, parsePanels, querySnapshots, queryUsed, renameQuery, SourceSection } from "@/lib/reporting/authoring";
import { DatasetEditor } from "./DatasetEditor";
import { DashboardEditor } from "./DashboardEditor";
import { DatasetPreview } from "./DatasetPreview";
import { DashboardViewer } from "./DashboardViewer";
import { TextField } from "./EditorFields";

type SourceDraft = { section: SourceSection; text: string; error: string };
export function ReportDesigner({ profile }: { profile: string }) {
  const { t } = useTranslation();
  const [assets, setAssets] = useState<AssetSummary[]>([]);
  const [asset, setAsset] = useState<Asset | null>(null);
  const [definition, setDefinition] = useState<Definition | null>(null);
  const [tab, setTab] = useState<EditorTab>(EditorTab.Sql);
  const [queryKey, setQueryKey] = useState("");
  const [queryName, setQueryName] = useState("");
  const [source, setSource] = useState<SourceDraft | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [users, setUsers] = useState<{ id: string; username: string }[]>([]);
  const [versions, setVersions] = useState<VersionSummary[]>([]);
  const [history, setHistory] = useState(false);
  const [preview, setPreview] = useState<Asset | null>(null);
  const [previewRefresh, setPreviewRefresh] = useState(0);
  const [publishedFingerprint, setPublishedFingerprint] = useState<string | null>(null);
  const selectionEpoch = useRef(0);
  const [validated, setValidated] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const alive = useRef(true);
  const working = useRef(false);
  const menu = useRef<HTMLDetailsElement>(null);
  const fingerprint = JSON.stringify(definition);
  const dirty = source !== null || !!definition && fingerprint !== JSON.stringify(asset?.definition);
  const dashboard = definition && "Dashboard" in definition.content ? definition.content.Dashboard : null;
  const query = dashboard?.queries.find((q) => q.key === queryKey) ?? dashboard?.queries[0];
  const reference = { profile_name: profile, asset_id: asset?.summary.id ?? "" };
  const archived = asset?.summary.archived ?? false;
  const change = (next: Definition) => { setDefinition(next); setValidated(""); setPreview(null); setNotice(""); setError(""); };
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { setQueryName(query?.key ?? ""); }, [query?.key]);
  useEffect(() => registerUnsavedDiscardHandler(() => {
    if (asset) setDefinition(structuredClone(asset.definition));
    setSource(null); setValidated(""); setPreview(null);
  }), [asset]);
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
  const perform = async (operation: () => Promise<void>) => {
    if (working.current) return;
    menu.current?.removeAttribute("open");
    working.current = true; setBusy(true); setError(""); setNotice("");
    try { await operation(); } catch (error) { if (alive.current) setError(translateError(error)); }
    finally { working.current = false; if (alive.current) setBusy(false); }
  };
  const adopt = (next: Asset) => {
    const complete = completeDefinition(next.definition, next.datasets, false);
    const epoch = ++selectionEpoch.current;
    setPublishedFingerprint(next.version > 0 ? JSON.stringify(next.definition) : null);
    if (next.version === 0 && next.summary.published_version > 0) void api.getReportAsset({ profile_name: profile, asset_id: next.summary.id }, ReadMode.Published).then((published) => {
      if (alive.current && selectionEpoch.current === epoch) setPublishedFingerprint(JSON.stringify(published.definition));
    }).catch(() => {});
    setAsset(next); setDefinition(complete); setSource(null); setPreview(null); setValidated(""); setHistory(false); setVersions([]); setQueryKey(""); setTab(EditorTab.Sql);
  };
  const saveCurrent = async (): Promise<Asset | null> => {
    if (!asset || !definition || source) return null;
    const next = dirty ? await api.saveReportDraft(reference, asset.summary.draft_revision, definition) : asset;
    if (!alive.current) return null;
    setAsset(next); setDefinition(structuredClone(next.definition));
    await reload();
    return alive.current ? next : null;
  };
  const validateCurrent = async (): Promise<Asset | null> => {
    setValidated(""); setPreview(null);
    const saved = await saveCurrent();
    if (!saved) return null;
    const result = await api.validateReport({ profile_name: profile, asset_id: saved.summary.id }, saved.summary.draft_revision);
    if (!alive.current) return null;
    setValidated(JSON.stringify(result.definition)); setNotice(t("reports-validation-success"));
    return result;
  };
  const select = (id: string) => void perform(async () => {
    if (!confirmDiscardUnsavedChanges(dirty)) return;
    const next = await api.getReportAsset({ profile_name: profile, asset_id: id }, ReadMode.Draft);
    if (alive.current) adopt(next);
  });
  const importDefinition = () => void perform(async () => {
    if (!confirmDiscardUnsavedChanges(dirty)) return;
    const path = await open({ multiple: false, filters: [{ name: "JSON", extensions: ["json"] }] });
    if (!path || !alive.current) return;
    const imported = parseDefinition(await readTextFile(path));
    if (!alive.current) return;
    const next = await api.importReportDefinition(profile, imported);
    if (alive.current) { adopt(next); await reload(); }
  });
  const exportDefinition = () => void perform(async () => {
    if (!definition) return;
    const path = await save({ defaultPath: `${asset?.summary.id ?? "report"}.json`, filters: [{ name: "JSON", extensions: ["json"] }] });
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
    menu.current?.removeAttribute("open");
    setPreview(null); setSource({ section, text: definitionText(section === SourceSection.Charts ? dashboard?.panels : definition), error: "" });
  };
  return <div className="space-y-5" data-report-designer="true" data-dirty={dirty ? "true" : undefined}>
    <div className="flex flex-wrap items-center gap-2">
      <select className="max-w-md rounded-md border bg-background px-3 py-2 text-sm" aria-label={t("reports-edit-asset")} value={asset?.summary.id ?? ""} disabled={busy} onChange={(event) => { if (event.target.value) select(event.target.value); }}>
        <option value="">{t("reports-edit-asset")}</option>{assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.title || t("reports-new-report")}{asset.kind === AssetKind.Dataset ? ` · ${t("reports-dataset")}` : ""}{asset.archived ? ` (${t("reports-archived")})` : ""}</option>)}
      </select>
      <Button disabled={busy} onClick={() => void perform(async () => {
        if (!confirmDiscardUnsavedChanges(dirty)) return;
        const next = await api.saveReportDraft({ profile_name: profile, asset_id: "" }, 0, newReport(t("reports-new-report")));
        if (alive.current) { adopt(next); await reload(); }
      })}>{t("reports-new-report")}</Button>
      <details ref={menu} className="relative"><summary className="cursor-pointer rounded-md border px-3 py-2 text-sm">{t("reports-definition-menu")}</summary><div className="absolute right-0 z-30 mt-2 flex min-w-56 flex-col gap-1 rounded-lg border bg-background p-2 shadow-md">
        <Button variant="ghost" disabled={busy} onClick={importDefinition}>{t("reports-import-definition")}</Button>
        {definition && <>
          <Button variant="ghost" disabled={busy || source?.section === SourceSection.Charts} onClick={exportDefinition}>{t("reports-export-definition")}</Button>
          <Button variant="ghost" disabled={busy || archived || source !== null} onClick={() => beginSource(SourceSection.Report)}>{t("reports-edit-definition")}</Button>
          <Button variant="ghost" disabled={busy || source !== null} onClick={() => void perform(async () => {
            const copy = structuredClone(definition); const content = "Dashboard" in copy.content ? copy.content.Dashboard : copy.content.Dataset;
            content.title = t("reports-copy-name", { name: content.title });
            if (!confirmDiscardUnsavedChanges(dirty)) return;
            const next = await api.saveReportDraft({ profile_name: profile, asset_id: "" }, 0, copy);
            if (alive.current) { adopt(next); await reload(); }
          })}>{t("reports-duplicate")}</Button>
          <Button variant="ghost" disabled={busy} onClick={() => void perform(async () => { const result = await api.listReportVersions(reference); if (alive.current) { setVersions(result.versions); setHistory(!history); } })}>{t("reports-history")}</Button>
          <Button variant="ghost" disabled={busy} onClick={() => select(asset!.summary.id)}>{t("reports-reload-draft")}</Button>
          <Button variant="ghost" disabled={busy || dirty} onClick={() => void perform(async () => {
            const next = await api.setReportArchived(reference, asset!.summary.draft_revision, !archived);
            if (alive.current) { adopt(next); await reload(); }
          })}>{t(archived ? "reports-unarchive" : "reports-archive")}</Button>
        </>}
      </div></details>
    </div>
    {!definition && <p className="rounded-lg border border-dashed p-8 text-sm text-muted-foreground">{t("reports-author-empty")}</p>}
    {asset && definition && <>
      <div className="space-y-3 rounded-xl border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{t("reports-report-settings")}</h2><span className="text-sm text-muted-foreground" role="status">{t(archived ? "reports-archived" : asset.summary.published_version === 0 ? "reports-status-unpublished" : "reports-status-published", { version: asset.summary.published_version })}{publishedFingerprint !== null && fingerprint !== publishedFingerprint ? ` · ${t("reports-status-changes")}` : ""}{dirty ? ` · ${t("reports-unsaved")}` : ""}</span></div>
        <fieldset disabled={busy || archived || source !== null} className="grid gap-3 md:grid-cols-2">
          <TextField label={t("reports-name")} value={dashboard?.title ?? ("Dataset" in definition.content ? definition.content.Dataset.title : "")} onChange={(title) => change(dashboard ? { ...definition, content: { Dashboard: { ...dashboard, title } } } : "Dataset" in definition.content ? { ...definition, content: { Dataset: { ...definition.content.Dataset, title } } } : definition)} />
          <TextField label={t("reports-description")} value={dashboard?.description ?? ("Dataset" in definition.content ? definition.content.Dataset.description : "")} onChange={(description) => change(dashboard ? { ...definition, content: { Dashboard: { ...dashboard, description } } } : "Dataset" in definition.content ? { ...definition, content: { Dataset: { ...definition.content.Dataset, description } } } : definition)} />
        </fieldset>
        <p className="text-xs text-muted-foreground">{t("reports-draft-help")}</p>
      </div>
      {history && <section className="space-y-2 rounded-lg border p-4"><h3 className="font-medium">{t("reports-history")}</h3>{versions.length === 0 && <p className="text-sm">{t("reports-no-versions")}</p>}{versions.map((version) => <div key={version.version} className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <span>{version.version} · {version.title} · {version.created_by} · {version.created_at}</span>
        <Button variant="outline" size="sm" disabled={busy || archived} onClick={() => void perform(async () => {
          if (!confirmDiscardUnsavedChanges(dirty)) return;
          const restored = await api.restoreReportDraft(reference, asset.summary.draft_revision, version.version);
          if (alive.current) { adopt(restored); setNotice(t("reports-restored")); await reload(); }
        })}>{t("reports-restore-draft")}</Button>
      </div>)}</section>}
      {source ? <section className="space-y-3 rounded-xl border p-4">
        <h3 className="font-medium">{t(source.section === SourceSection.Report ? "reports-edit-definition" : "reports-edit-charts")}</h3>
        <p className="text-sm text-muted-foreground">{t("reports-source-help")}</p>
        <Textarea disabled={busy} aria-label={t("reports-edit-definition")} aria-invalid={!!source.error} aria-describedby={source.error ? "report-source-error" : undefined} className="min-h-[28rem] font-mono text-sm" spellCheck={false} value={source.text} onChange={(event) => setSource({ ...source, text: event.target.value, error: "" })} />
        {source.error && <p id="report-source-error" role="alert" className="text-sm text-destructive">{source.error}</p>}
        <div className="flex gap-2"><Button disabled={busy} onClick={applySource}>{t("reports-apply-definition")}</Button><Button variant="outline" disabled={busy} onClick={() => { if (confirmDiscardUnsavedChanges(true)) setSource(null); }}>{t("reports-discard-source")}</Button></div>
      </section> : <>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label={t("reports-report-settings")}>{(dashboard ? Object.values(EditorTab) : [EditorTab.Sql]).map((value) => <Button key={value} id={`report-tab-${value}`} role="tab" aria-selected={tab === value} tabIndex={tab === value ? 0 : -1} onKeyDown={(event) => {
          const tabs = dashboard ? Object.values(EditorTab) : [EditorTab.Sql];
          const index = tabs.indexOf(value);
          const next = event.key === "ArrowRight" ? tabs[(index + 1) % tabs.length] : event.key === "ArrowLeft" ? tabs[(index + tabs.length - 1) % tabs.length] : event.key === "Home" ? tabs[0] : event.key === "End" ? tabs[tabs.length - 1] : null;
          if (next) { event.preventDefault(); setTab(next); document.getElementById(`report-tab-${next}`)?.focus(); }
        }} aria-controls={`report-section-${value}`} variant={tab === value ? "default" : "outline"} disabled={busy} onClick={() => setTab(value)}>{t(`reports-tab-${value}`)}</Button>)}</div>
        <fieldset role="tabpanel" id={`report-section-${tab}`} aria-labelledby={`report-tab-${tab}`} disabled={busy || archived} className="min-w-0 space-y-4 rounded-xl border p-4 disabled:opacity-70">
          {tab === EditorTab.Sql && (dashboard ? <>
            <p className="text-sm text-muted-foreground">{t("reports-query-help")}</p>
            <div className="flex flex-wrap gap-2">
              <select aria-label={t("reports-query")} className="rounded-md border bg-background px-3 py-2 text-sm" value={query?.key ?? ""} onChange={(event) => setQueryKey(event.target.value)}>{dashboard.queries.map((q) => <option key={q.key} value={q.key}>{q.key} · {q.definition.title}</option>)}</select>
              <Button variant="outline" disabled={dashboard.queries.length >= 64} onClick={() => {
                const key = nextKey("query", dashboard.queries.map((q) => q.key)); const next = newDataset(key);
                if ("Dataset" in next.content) { change({ ...definition, content: { Dashboard: { ...dashboard, queries: [...dashboard.queries, { key, definition: next.content.Dataset }] } } }); setQueryKey(key); }
              }}>{t("reports-add-query")}</Button>
              {query && <Button variant="ghost" disabled={queryUsed(dashboard, query.key)} title={t("reports-remove-query-help")} onClick={() => change({ ...definition, content: { Dashboard: { ...dashboard, queries: dashboard.queries.filter((q) => q.key !== query.key) } } })}>{t("reports-remove-query")}</Button>}
            </div>
            {query && <>
              <div className="flex items-end gap-2"><label className="space-y-1 text-sm">{t("reports-query-key")}<Input value={queryName} onChange={(event) => setQueryName(event.target.value)} /></label><Button variant="outline" disabled={queryName === query.key} onClick={() => { try { change({ ...definition, content: { Dashboard: renameQuery(dashboard, query.key, queryName) } }); setQueryKey(queryName); } catch (error) { setError(translateError(error)); } }}>{t("reports-rename-query")}</Button></div>
              <DatasetEditor key={query.key} profile={profile} dataset={query.definition} onChange={(dataset) => change({ ...definition, content: { Dashboard: { ...dashboard, queries: dashboard.queries.map((q) => q.key === query.key ? { ...q, definition: dataset } : q) } } })} />
            </>}
          </> : "Dataset" in definition.content ? <DatasetEditor profile={profile} dataset={definition.content.Dataset} onChange={(Dataset) => change({ schema_version: 1, content: { Dataset } })} /> : null)}
          {dashboard && tab !== EditorTab.Sql && <>
            {tab === EditorTab.Charts && <Button variant="outline" onClick={() => beginSource(SourceSection.Charts)}>{t("reports-edit-charts")}</Button>}
            <DashboardEditor section={tab} profile={profile} dashboard={dashboard} datasets={querySnapshots(dashboard.queries)} dashboards={assets.filter((a) => a.kind === AssetKind.Dashboard && a.published_version > 0 && !a.archived)} roles={roles} users={users} onChange={(Dashboard) => change({ schema_version: 1, content: { Dashboard } })} />
          </>}
        </fieldset>
      </>}
      {preview && <section className="space-y-4 rounded-xl border p-4"><div className="flex items-center justify-between"><h2 className="text-lg font-semibold">{t("reports-preview")}</h2><Button variant="ghost" onClick={() => setPreview(null)}>{t("reports-close-preview")}</Button></div><p className="text-sm text-muted-foreground">{t("reports-preview-help")}</p>
        {"Dataset" in preview.definition.content ? <DatasetPreview key={`${preview.summary.id}:${preview.summary.draft_revision}:${previewRefresh}`} asset={preview} />
          : <DashboardViewer key={`${preview.summary.id}:${preview.summary.draft_revision}`} asset={preview} refresh={previewRefresh} preview onRefresh={() => setPreviewRefresh((value) => value + 1)} onOpen={() => setNotice(t("reports-preview-navigation"))} />}
      </section>}
      <div className="sticky bottom-0 z-20 space-y-2 rounded-lg border bg-background p-3 shadow-sm">
        {error && <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription></Alert>}
        {notice && <p className="text-sm text-muted-foreground" role="status">{notice}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" disabled={busy || archived || source !== null} onClick={() => void perform(async () => { if (await saveCurrent()) setNotice(t("reports-draft-saved")); })}>{t("reports-save-draft")}</Button>
          <Button variant="outline" disabled={busy || archived || source !== null} onClick={() => void perform(async () => { await validateCurrent(); })}>{t("reports-validate")}</Button>
          <Button variant="outline" disabled={busy || archived || source !== null} onClick={() => void perform(async () => { const result = await validateCurrent(); if (result) { setPreview(result); setPreviewRefresh((value) => value + 1); } })}>{t("reports-preview")}</Button>
          <Button disabled={busy || archived || dirty || validated !== fingerprint} onClick={() => void perform(async () => {
            setValidated("");
            const next = await api.publishReport(reference, asset.summary.draft_revision);
            if (alive.current) { adopt(next); setNotice(t("reports-published")); await reload(); }
          })}>{t("reports-publish")}</Button>
          <span className="text-xs text-muted-foreground">{t(busy ? "reports-author-working" : source ? "reports-author-apply-before-save" : validated === fingerprint ? "reports-ready-publish" : "reports-validate-help")}</span>
        </div>
      </div>
    </>}
    {!definition && error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
  </div>;
}
