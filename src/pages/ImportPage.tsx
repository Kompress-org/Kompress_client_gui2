import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { CheckCircle2, Download, FileInput, Upload } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api, type ImportDateFormat, type ImportDestinationColumn, type ImportInspection, type ImportMapping, type ImportPreview, type ImportProgress, type ImportSourceColumn } from "@/api/tauri";
import { translate as tr, translateError } from "@/i18n";
import { permitsTable } from "@/lib/authz";
import { useAuth, useWorkspace } from "@/stores/app";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";

type Step = "source" | "mapping" | "preview";
type Scope = { name: string; label: string; tables: string[] };
type MappingState = Record<string, number | null>;

const DATE_FORMATS: Array<{ value: ImportDateFormat; key: string }> = [
  { value: "yy-mm-dd", key: "import-date-format-yy-mm-dd" },
  { value: "dd-mm-yy", key: "import-date-format-dd-mm-yy" },
  { value: "yyyy-mm-dd", key: "import-date-format-yyyy-mm-dd" },
  { value: "dd-mm-yyyy", key: "import-date-format-dd-mm-yyyy" },
];

const nameOf = (table: any) => String(table?.name ?? table?.table_name ?? table?.tableName ?? "");
const sourceLabel = (source: ImportSourceColumn) => source.name.trim()
  ? tr("import-source-option", { name: source.name, position: source.position })
  : tr("import-source-unnamed", { position: source.position });
const duration = (seconds: number | null) => seconds == null ? tr("import-progress-unknown-yet")
  : seconds < 60 ? tr("import-progress-seconds", { seconds })
  : tr("import-progress-minutes", { minutes: Math.floor(seconds / 60), seconds: seconds % 60 });
const mappingPayload = (destinations: ImportDestinationColumn[], mapping: MappingState): ImportMapping[] => destinations.map((destination) => ({ destinationKey: destination.key, sourcePosition: mapping[destination.key] ?? null }));

export default function ImportPage() {
  const navigate = useNavigate();
  const auth = useAuth();
  const workspace = useWorkspace();
  const [scopes, setScopes] = useState<Scope[]>([]);
  const [profile, setProfile] = useState("");
  const [table, setTable] = useState("");
  const [csvData, setCsvData] = useState("");
  const [fileName, setFileName] = useState("");
  const [dateFormat, setDateFormat] = useState<ImportDateFormat>("yyyy-mm-dd");
  const [step, setStep] = useState<Step>("source");
  const [inspection, setInspection] = useState<ImportInspection | null>(null);
  const [mapping, setMapping] = useState<MappingState>({});
  const [selectedSources, setSelectedSources] = useState<Set<number>>(new Set());
  const [selectionAnchor, setSelectionAnchor] = useState<number | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [successOpen, setSuccessOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const catalogueRequest = useRef(0);
  const tables = scopes.find((scope) => scope.name === profile)?.tables ?? [];
  const sources = inspection?.sources ?? [];
  const destinations = inspection?.destinations ?? [];
  const usedSources = useMemo(() => new Map(Object.entries(mapping).filter((entry): entry is [string, number] => entry[1] != null).map(([key, position]) => [position, destinations.find((destination) => destination.key === key)?.name ?? ""])), [destinations, mapping]);

  useEffect(() => {
    const request = ++catalogueRequest.current;
    setBusy(true);
    Promise.all([api.getProfileTree(), api.getTableCatalog()]).then(([tree, globalCatalog]) => {
      if (request !== catalogueRequest.current) return;
      const shared = String(tree?.shared_profile_name ?? tree?.sharedProfileName ?? "");
      const byScope = new Map<string, Scope>();
      const add = (scopeName: string, label: string, candidate: string) => {
        if (!scopeName || !candidate || !permitsTable(auth.permissions, scopeName, candidate, "import")) return;
        const scope = byScope.get(scopeName) ?? { name: scopeName, label, tables: [] };
        if (!scope.tables.includes(candidate)) scope.tables.push(candidate);
        byScope.set(scopeName, scope);
      };
      for (const candidate of globalCatalog?.tables ?? globalCatalog ?? []) if (candidate?.global) add(shared, tr("admin-global-label"), nameOf(candidate));
      for (const candidateProfile of tree?.profiles ?? []) {
        const name = String(candidateProfile?.name ?? "");
        for (const candidate of candidateProfile?.tables ?? []) if (!candidate?.global) add(name, name, nameOf(candidate));
      }
      for (const permission of auth.permissions) {
        if (permission.action !== "import" || !permission.object.startsWith("data:")) continue;
        const [scopeName, candidate] = permission.object.slice(5).split("/");
        if (!scopeName || !candidate || scopeName.includes("*") || candidate.includes("*")) continue;
        add(scopeName, scopeName === shared ? tr("admin-global-label") : scopeName, candidate);
      }
      const next = [...byScope.values()].map((scope) => ({ ...scope, tables: scope.tables.sort() }));
      setScopes(next);
      const preferred = workspace.selectedProfileForTable || workspace.selectedProfile;
      setProfile((current) => next.some((scope) => scope.name === current) ? current : next.some((scope) => scope.name === preferred) ? preferred : next[0]?.name ?? "");
    }).catch((cause) => setError(translateError(cause))).finally(() => { if (request === catalogueRequest.current) setBusy(false); });
  }, [auth.permissions, workspace.selectedProfile, workspace.selectedProfileForTable]);

  useEffect(() => { void api.getCurrentImportProgress().then((current) => { if (current?.status === "running") setProgress(current); }).catch(() => {}); }, []);
  useEffect(() => {
    if (!progress || progress.status !== "running") return;
    let cancelled = false;
    const timer = window.setInterval(() => { void api.getImportProgress(progress.id).then((next) => {
      if (cancelled) return;
      setProgress(next);
      if (next.status === "succeeded") setSuccessOpen(true);
    }).catch((cause) => {
      if (cancelled) return;
      const message = translateError(cause);
      setProgress((current) => current ? { ...current, status: "failed", error: message } : null);
    }); }, 1000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [progress?.id, progress?.status]);

  function resetPreparation() {
    setStep("source"); setInspection(null); setMapping({}); setSelectedSources(new Set()); setSelectionAnchor(null); setPreview(null); setError("");
  }
  function changeProfile(value: string) { setProfile(value); setTable(""); resetPreparation(); }
  async function pickFile() {
    const selected = await open({ multiple: false, filters: [{ name: "CSV", extensions: ["csv"] }] });
    if (typeof selected !== "string") return;
    setBusy(true); setError("");
    try { setCsvData(await api.readImportCsv(selected)); setFileName(selected.split(/[\\/]/).pop() ?? selected); resetPreparation(); }
    catch (cause) { setError(translateError(cause)); } finally { setBusy(false); }
  }
  async function continueToMapping() {
    setBusy(true); setError("");
    try {
      const inspected = await api.inspectImportCsv(profile, table, csvData);
      setInspection(inspected); setMapping(Object.fromEntries(inspected.destinations.map((destination) => [destination.key, null]))); setSelectedSources(new Set()); setStep("mapping");
    } catch (cause) { setError(translateError(cause)); } finally { setBusy(false); }
  }
  function chooseSource(position: number, event: ReactMouseEvent) {
    const next = new Set(selectedSources);
    if (event.shiftKey && selectionAnchor != null) {
      if (!event.ctrlKey && !event.metaKey) next.clear();
      for (let current = Math.min(selectionAnchor, position); current <= Math.max(selectionAnchor, position); current += 1) next.add(current);
    } else if (event.ctrlKey || event.metaKey) { if (next.has(position)) next.delete(position); else next.add(position); setSelectionAnchor(position); }
    else { next.clear(); next.add(position); setSelectionAnchor(position); }
    setSelectedSources(next);
  }
  function assignSources(positions: number[], destinationIndex: number) {
    const usable = positions.slice(0, destinations.length - destinationIndex);
    if (!usable.length) return;
    setMapping((current) => {
      const next = { ...current };
      for (const key of Object.keys(next)) if (next[key] != null && usable.includes(next[key]!)) next[key] = null;
      usable.forEach((position, offset) => { next[destinations[destinationIndex + offset].key] = position; });
      return next;
    });
    setSelectedSources(new Set()); setSelectionAnchor(null);
  }
  function setDestination(key: string, raw: string) {
    const value = raw === "unmapped" ? null : Number(raw);
    setMapping((current) => {
      const next = { ...current };
      if (value != null) for (const candidate of Object.keys(next)) if (candidate !== key && next[candidate] === value) next[candidate] = null;
      next[key] = value; return next;
    });
  }
  function mapInOrder() { setMapping(Object.fromEntries(destinations.map((destination, index) => [destination.key, sources[index]?.position ?? null]))); setSelectedSources(new Set()); }
  async function preparePreview() {
    if (!inspection) return;
    setBusy(true); setError("");
    try { setPreview(await api.previewImportCsv(profile, table, csvData, dateFormat, mappingPayload(destinations, mapping))); setStep("preview"); }
    catch (cause) { setError(translateError(cause)); } finally { setBusy(false); }
  }
  async function downloadPrepared() {
    if (!preview) return;
    try { const path = await save({ defaultPath: `${table}_prepared.csv`, filters: [{ name: "CSV", extensions: ["csv"] }] }); if (path) await writeTextFile(path, preview.csv); }
    catch (cause) { setError(translateError(cause)); }
  }
  async function startImport() {
    if (!inspection) return;
    setBusy(true); setError("");
    try { setProgress(await api.startImportCsv(profile, table, csvData, dateFormat, mappingPayload(destinations, mapping))); }
    catch (cause) { setError(translateError(cause)); } finally { setBusy(false); }
  }
  const ignoredLabels = preview?.ignoredPositions.map((position) => { const source = sources.find((candidate) => candidate.position === position); return source ? sourceLabel(source) : String(position); }) ?? [];

  return <div className="space-y-4">
    <div><h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight"><FileInput className="h-6 w-6 text-primary" />{tr("import-title")}</h1><p className="text-sm text-muted-foreground">{tr("import-lead")}</p></div>
    {error && <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap [overflow-wrap:anywhere]">{error}</AlertDescription></Alert>}
    {progress?.status === "failed" && <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap">{progress.csvRow != null ? tr("import-failure-no-rows-message", { row: progress.csvRow, error: progress.error ?? "" }) : `${tr("import-error-title")}\n${progress.error ?? ""}`}</AlertDescription></Alert>}
    {progress?.status === "running" && <Card><CardHeader><CardTitle>{tr("import-progress-heading", { table: progress.tableName })}</CardTitle><CardDescription>{tr("import-progress-hint")}</CardDescription></CardHeader><CardContent className="space-y-4">
      <p className="text-sm font-medium">{tr("import-progress-rows", { inserted: progress.stagedRows, total: progress.totalRows })}</p><Progress value={progress.percent} aria-label={tr("import-progress-label")} />
      <dl className="grid gap-3 text-sm sm:grid-cols-3"><div><dt className="text-muted-foreground">{tr("import-progress-elapsed")}</dt><dd>{duration(progress.elapsedSeconds)}</dd></div><div><dt className="text-muted-foreground">{tr("import-progress-rate")}</dt><dd>{progress.rowsPerSecond == null ? tr("import-progress-unknown-yet") : tr("import-progress-rate-value", { rows: progress.rowsPerSecond })}</dd></div><div><dt className="text-muted-foreground">{tr("import-progress-remaining")}</dt><dd>{duration(progress.remainingSeconds)}</dd></div></dl>
    </CardContent></Card>}
    <Card><CardHeader><CardTitle>{step === "source" ? tr("import-csv-file") : step === "mapping" ? tr("import-mapping-heading", { table }) : tr("import-preview-heading", { table })}</CardTitle>{step !== "source" && <CardDescription>{tr("import-carried", { scope: profile, table })}</CardDescription>}</CardHeader><CardContent className="space-y-5">
      {step === "source" && <><div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2"><Label>{tr("import-scope")}</Label><Select value={profile} onValueChange={changeProfile} disabled={busy}><SelectTrigger className="w-full"><SelectValue placeholder={tr("import-choose-scope")} /></SelectTrigger><SelectContent>{scopes.map((scope) => <SelectItem key={scope.name} value={scope.name}>{scope.label}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-2"><Label>{tr("import-target-tables")}</Label><Select value={table} onValueChange={(value) => { setTable(value); resetPreparation(); }} disabled={!profile || busy}><SelectTrigger className="w-full"><SelectValue placeholder={tr("import-choose-table")} /></SelectTrigger><SelectContent>{tables.map((candidate) => <SelectItem key={candidate} value={candidate}>{candidate}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-2 md:col-span-2"><Label>{tr("import-csv-file")}</Label><div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" onClick={() => void pickFile()} disabled={busy}><Upload className="mr-2 h-4 w-4" />{tr("gui-browse")}</Button>{fileName && <Badge variant="secondary" className="max-w-full break-all">{fileName}</Badge>}</div></div>
        <div className="space-y-2"><Label>{tr("import-date-format")}</Label><Select value={dateFormat} onValueChange={(value) => { setDateFormat(value as ImportDateFormat); resetPreparation(); }}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent>{DATE_FORMATS.map((format) => <SelectItem key={format.value} value={format.value}>{tr(format.key)}</SelectItem>)}</SelectContent></Select><p className="text-xs text-muted-foreground">{tr("import-date-format-hint")}</p></div>
        <div className="space-y-2 md:col-span-2"><Label htmlFor="csv-data">{tr("import-csv-data")}</Label><Textarea id="csv-data" rows={12} value={csvData} onChange={(event) => { setCsvData(event.target.value); setFileName(""); resetPreparation(); }} className="font-mono text-xs" /><p className="text-xs text-muted-foreground">{tr("import-csv-format-hint")}</p></div>
      </div><div className="flex justify-between gap-2"><Button variant="ghost" onClick={() => navigate("/")}>{tr("common-cancel")}</Button><Button onClick={() => void continueToMapping()} disabled={busy || !profile || !table || !csvData.trim()}>{tr("import-continue")}</Button></div></>}
      {step === "mapping" && inspection && <><p className="text-sm text-muted-foreground">{tr("import-mapping-hint")}</p><div className="flex flex-wrap gap-2"><Badge variant="secondary">{usedSources.size} {tr("import-summary-mapped-short")}</Badge><Badge variant="outline">{destinations.length - usedSources.size} {tr("import-summary-attention-short")}</Badge><span className="text-sm text-muted-foreground">{tr("import-mapping-rows", { rows: inspection.sourceRows })}</span></div>
        <div className="flex flex-wrap gap-2"><Button type="button" variant="secondary" size="sm" onClick={mapInOrder}>{tr("import-map-in-order")}</Button><Button type="button" variant="secondary" size="sm" onClick={() => setMapping(Object.fromEntries(destinations.map((destination) => [destination.key, null])))}>{tr("import-clear-all-mappings")}</Button></div>
        <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]"><section className="min-w-0 space-y-3 rounded-lg border p-3"><div className="flex justify-between gap-2"><h3 className="font-semibold">{tr("import-csv-columns")}</h3><span className="text-xs text-muted-foreground">{selectedSources.size} / {sources.length}</span></div><p className="text-xs text-muted-foreground">{tr("import-csv-columns-hint")}</p><div className="flex gap-2"><Button type="button" variant="outline" size="xs" onClick={() => setSelectedSources(new Set(sources.map((source) => source.position)))}>{tr("import-select-all-columns")}</Button><Button type="button" variant="outline" size="xs" onClick={() => setSelectedSources(new Set())}>{tr("import-clear-selection")}</Button></div><div className="grid gap-2 sm:grid-cols-2">{sources.map((source) => {
          const selected = selectedSources.has(source.position); const target = usedSources.get(source.position);
          return <button key={source.position} type="button" draggable onClick={(event) => chooseSource(source.position, event)} onDragStart={(event) => event.dataTransfer.setData("text/plain", (selected ? [...selectedSources].sort((a, b) => a - b) : [source.position]).join(","))} className={`min-w-0 rounded-md border p-2 text-left ${selected ? "border-primary bg-primary/10" : target ? "border-green-500/60 bg-green-500/5" : "hover:bg-muted"}`}><code className="block truncate text-xs">{source.name || tr("import-source-column", { position: source.position })}</code><small className="block truncate text-muted-foreground">{source.example}</small>{target && <small className="block truncate text-green-700 dark:text-green-300">→ {target}</small>}</button>;
        })}</div></section><section className="min-w-0 space-y-3 rounded-lg border p-3"><h3 className="font-semibold">{tr("import-table-columns")}</h3><p className="text-xs text-muted-foreground">{tr("import-table-columns-hint")}</p><div className="space-y-2">{destinations.map((destination, index) => {
          const chosen = mapping[destination.key]; const chosenSource = sources.find((source) => source.position === chosen);
          return <div key={destination.key} onClick={() => assignSources([...selectedSources].sort((a, b) => a - b), index)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); assignSources(event.dataTransfer.getData("text/plain").split(",").map(Number).filter(Boolean), index); }} className={`grid min-w-0 gap-2 rounded-md border p-3 md:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)_auto] md:items-center ${chosen ? "border-primary/50" : ""}`}><div className="min-w-0"><code className="block truncate text-xs">{destination.name}</code>{destination.required && <Badge variant="outline" className="mt-1 text-[10px]">{tr("import-required-short")}</Badge>}</div><div className="min-w-0" onClick={(event) => event.stopPropagation()}><Select value={chosen == null ? "unmapped" : String(chosen)} onValueChange={(value) => setDestination(destination.key, value)}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="unmapped">{tr("import-destination-unmapped")}</SelectItem>{sources.map((source) => <SelectItem key={source.position} value={String(source.position)} disabled={usedSources.has(source.position) && chosen !== source.position}>{sourceLabel(source)}</SelectItem>)}</SelectContent></Select>{chosenSource && <p className="mt-1 truncate text-xs text-muted-foreground">{chosenSource.example}</p>}</div><Button type="button" variant="ghost" size="sm" disabled={chosen == null} onClick={(event) => { event.stopPropagation(); setDestination(destination.key, "unmapped"); }}>{tr("import-clear-mapping")}</Button></div>;
        })}</div></section></div><div className="flex justify-between gap-2"><Button variant="secondary" onClick={() => setStep("source")}>{tr("import-back-to-source")}</Button><Button onClick={() => void preparePreview()} disabled={busy || usedSources.size === 0}>{tr("import-to-preview")}</Button></div></>}
      {step === "preview" && preview && <><dl className="grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-4"><div><dt className="text-muted-foreground">{tr("import-summary-rows")}</dt><dd className="font-semibold">{preview.sourceRows}</dd></div><div><dt className="text-muted-foreground">{tr("import-summary-columns-used")}</dt><dd>{preview.columns.join(", ")}</dd></div><div><dt className="text-muted-foreground">{tr("import-summary-ignored")}</dt><dd>{ignoredLabels.join(", ") || "—"}</dd></div><div><dt className="text-muted-foreground">{tr("import-summary-empty")}</dt><dd>{preview.emptyColumns.join(", ") || "—"}</dd></div></dl>
        {preview.missingRequired.length > 0 && <Alert variant="destructive"><AlertDescription>{tr("import-summary-missing-required", { columns: preview.missingRequired.join(", ") })}</AlertDescription></Alert>}
        <div className="max-h-[420px] overflow-auto rounded-lg border"><Table><TableHeader className="sticky top-0 z-10 bg-card"><TableRow>{preview.columns.map((column) => <TableHead key={column} className="whitespace-nowrap font-mono text-xs">{column}</TableHead>)}</TableRow></TableHeader><TableBody>{preview.rows.map((row, rowIndex) => <TableRow key={rowIndex}>{preview.columns.map((column, columnIndex) => <TableCell key={column} className="max-w-[220px] truncate font-mono text-xs" title={row[columnIndex] ?? ""}>{row[columnIndex] ?? ""}</TableCell>)}</TableRow>)}</TableBody></Table></div>
        {preview.hiddenRows > 0 && <p className="text-xs text-muted-foreground">{tr("import-preview-more-rows", { rows: preview.hiddenRows })}</p>}<details className="rounded-lg border p-3"><summary className="cursor-pointer font-medium">{tr("import-prepared-csv")}</summary><p className="mt-2 text-xs text-muted-foreground">{tr("import-prepared-csv-hint")}</p><pre className="mt-2 max-h-[300px] overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-3 text-xs">{preview.csv}</pre></details>
        <div className="flex flex-wrap justify-between gap-2"><Button variant="secondary" onClick={() => setStep("mapping")}>{tr("import-back-to-mapping")}</Button><div className="flex gap-2"><Button variant="secondary" onClick={() => void downloadPrepared()}><Download className="mr-2 h-4 w-4" />{tr("import-download-prepared")}</Button><Button onClick={() => void startImport()} disabled={busy || progress?.status === "running"}><Upload className="mr-2 h-4 w-4" />{tr("import-import-rows")}</Button></div></div></>}
    </CardContent></Card>
    <Dialog open={successOpen} onOpenChange={setSuccessOpen}><DialogContent><DialogHeader><DialogTitle className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-green-600" />{tr("import-success-title")}</DialogTitle><DialogDescription>{tr("import-success-message", { inserted: progress?.insertedRows ?? 0, source_rows: progress?.totalRows ?? 0, table: progress?.tableName ?? table })}</DialogDescription></DialogHeader><DialogFooter showCloseButton /></DialogContent></Dialog>
  </div>;
}
